import { chargedFor, MONTHLY, regularPayments } from "@aqmoney/core/insights/insights.ts";
import { payeeOf } from "@aqmoney/core/lib/breakdown.ts";
import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import type { SubscriptionChoice } from "@aqmoney/core/lib/device-preferences.ts";
import { categoryOf, flowOf } from "@aqmoney/core/lib/ledger.ts";
import { sumMoney, transactionLegs } from "@aqmoney/core/lib/money.ts";
import { monthOf, monthRange, shiftMonth } from "@aqmoney/core/lib/month.ts";
import { convertAt, dayNumber, noteOf, shiftDate } from "@aqmoney/core/lib/rates.ts";
import { transactionOf } from "@aqmoney/core/lib/schedule.ts";
import type { Reminder, ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

const SUBSCRIPTIONS = /подпис|subscri|жазыл/iu;
const YEARLY = /на год|годов|annual|yearly|per year|жылдық|домен|domain/iu;
const PLAIN = /подпис|subscri|жазыл|premium/iu;

const named = (tag: Tag | undefined) => tag !== undefined && SUBSCRIPTIONS.test(tag.title);

/** The reader's own category of subscriptions, by its title as interest is found, and what is under it. */
function subscriptionTags(tags: ReadonlyMap<string, Tag>): Set<string> {
  return new Set(
    [...tags.values()].flatMap((tag) =>
      named(tag) || named(tags.get(tag.parent ?? "")) ? [tag.id] : [],
    ),
  );
}

export function anniversary(date: string, months: number) {
  return monthRange(shiftMonth(monthOf(date), months), Number(date.slice(8))).from;
}

export function subscriptions(
  transactions: ReadonlyArray<Transaction>,
  ctx: AnalyticsContext,
  today: string,
  choices: ReadonlyArray<SubscriptionChoice>,
  markers: ReadonlyArray<ReminderMarker>,
  reminders: ReadonlyArray<Reminder>,
) {
  // Who keeps subscriptions in a category of their own has already told them from rent and other bills.
  const own = subscriptionTags(ctx.tagsById);
  const filed = (tag: Tag | null | undefined) => own.size === 0 || own.has(tag?.id ?? "");
  const first = shiftDate(anniversary(today, -12), 1);
  // The same payee matching as regularPayments. Keep the original charge currency for tariff changes.
  const names = new Map(
    regularPayments(transactions, ctx, today).flatMap((r) =>
      filed(r.tag) ? [[r.payee.toLocaleLowerCase(), r.payee]] : [],
    ),
  );
  const saved = new Map(choices.map((c) => [c.payee.toLocaleLowerCase(), c]));
  for (const [key, choice] of saved) {
    names.set(key, choice.payee);
  }

  const plans = new Map(reminders.map((r) => [r.id, r]));
  const next = new Map<string, ReminderMarker>();
  for (const marker of markers) {
    if (marker.state !== "planned" || marker.date < today) {
      continue;
    }
    const t = transactionOf(marker, marker.date);
    const payee = payeeOf(t, ctx.merchantsById);
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (!payee || flow?.side !== "expense" || flow.refund) {
      continue;
    }
    const key = payee.toLocaleLowerCase();
    if (!filed(categoryOf(t, ctx.tagsById)) && !names.has(key)) {
      continue;
    }
    const plan = plans.get(marker.reminder);
    // A one-off purchase at the same shop is not a scheduled renewal.
    if (plan?.step !== 1 || (plan.interval !== "month" && plan.interval !== "year")) {
      continue;
    }
    names.set(key, payee);
    const prior = next.get(key);
    if (!prior || marker.date < prior.date) {
      next.set(key, marker);
    }
  }

  const known = new Set(names.keys());
  // One charge a year has no pattern to find, only its category and what is written about it.
  for (const t of transactions) {
    const payee = payeeOf(t, ctx.merchantsById);
    const key = payee?.toLocaleLowerCase();
    const inYear = t.date >= first && t.date <= today;
    if (payee && key && inYear && own.has(categoryOf(t, ctx.tagsById)?.id ?? "")) {
      const text = `${payee} ${t.comment ?? ""}`;
      if (!names.has(key) && (YEARLY.test(text) || PLAIN.test(text))) {
        names.set(key, payee);
      }
    }
  }
  const byPayee = new Map<string, Array<Transaction>>();
  for (const t of transactions) {
    if (t.date > today) {
      continue;
    }
    const key = payeeOf(t, ctx.merchantsById)?.toLocaleLowerCase();
    if (!key || !names.has(key)) {
      continue;
    }
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow?.side !== "expense" || flow.refund) {
      continue;
    }
    const history = byPayee.get(key) ?? [];
    history.push(t);
    byPayee.set(key, history);
  }

  /** Paid once in the last year, and for the year: it says so, or no other month was charged since. */
  const onceAYear = (history: ReadonlyArray<Transaction>) => {
    const [last, before] = history.filter((t) => t.date >= first);
    return (
      last !== undefined &&
      before === undefined &&
      (YEARLY.test(last.comment ?? "") || dayNumber(today) - dayNumber(last.date) > MONTHLY.most)
    );
  };
  const items = Array.from(names)
    .flatMap(([key, payee]) => {
      const history = (byPayee.get(key) ?? []).sort(
        (a, b) => b.date.localeCompare(a.date) || b.created - a.created,
      );
      const last = history[0];
      const marker = next.get(key);
      const sample = last ?? (marker && transactionOf(marker, marker.date));
      if (!sample) {
        return [];
      }
      const choice = saved.get(key);
      const yearly = marker ? plans.get(marker.reminder)?.interval === "year" : onceAYear(history);
      if (!known.has(key) && !yearly) {
        return [];
      }
      const status = choice?.status ?? (own.size > 0 && known.has(key) ? "active" : "suggested");
      const unexpected =
        choice?.status === "cancelled" &&
        history.some(
          (t) => t.date > choice.date || (t.date === choice.date && !choice.known.includes(t.id)),
        );
      // For manually tracked old purchases, keep the original day even across short months.
      const thisMonth = monthRange(monthOf(today), Number(sample.date.slice(8))).from;
      const nextDate =
        marker?.date ??
        (yearly
          ? anniversary(sample.date, 12)
          : thisMonth >= today && thisMonth > sample.date
            ? thisMonth
            : monthRange(shiftMonth(monthOf(today), 1), Number(sample.date.slice(8))).from);
      const price = chargedFor(sample);
      const paid = history
        .filter((t) => t.date >= first)
        .map((t) => convertAt(transactionLegs(t).outcome, t.date, ctx.rates));
      const estimate = convertAt(price, today, ctx.rates);
      return [
        {
          id: sample.id,
          payee,
          key,
          history,
          marker,
          price,
          status,
          choice,
          unexpected,
          yearly,
          nextDate,
          paid,
          estimate,
          annual: sumMoney(
            ctx.rates.base,
            Array.from({ length: yearly ? 1 : 12 }, () => estimate.money),
          ),
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.unexpected) - Number(a.unexpected) ||
        a.nextDate.localeCompare(b.nextDate) ||
        a.payee.localeCompare(b.payee),
    );

  const active = items.filter((item) => item.status === "active");
  const paid = items
    .filter((item) => item.status === "active" || item.status === "cancelled")
    .flatMap((item) => item.paid);
  return {
    items,
    active,
    paid: sumMoney(
      ctx.rates.base,
      paid.map((v) => v.money),
    ),
    paidRates: noteOf(paid),
    annual: sumMoney(
      ctx.rates.base,
      active.map((i) => i.annual),
    ),
    annualRates: noteOf(active.map((i) => i.estimate)),
  };
}
export type Subscription = ReturnType<typeof subscriptions>["items"][number];
