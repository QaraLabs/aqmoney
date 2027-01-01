import { useSelector } from "@tanstack/react-store";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { useToday } from "#/hooks/use-today.ts";
import { chargedFor } from "#/insights/insights.ts";
import { payeeOf } from "#/lib/breakdown.ts";
import { subscriptionChoices } from "#/lib/device-preferences.ts";
import type { SubscriptionChoice } from "#/lib/device-preferences.ts";
import { formatDate } from "#/lib/format-date.ts";
import { flowOf } from "#/lib/ledger.ts";
import type { RateTable } from "#/lib/rates.ts";
import { shared } from "#/lib/shared.ts";
import { useRateTable } from "#/shared/api/rates/queries.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers, useReminders } from "#/shared/api/zenmoney/reminders.ts";
import type { Reminder, ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { anniversary, subscriptions } from "./subscriptions.ts";
import type { Subscription } from "./subscriptions.ts";

// Subscriptions (DESIGN.md, Subscriptions), in the browser and in the iPhone app.

const found = shared(
  (
    transactions: ReadonlyArray<Transaction>,
    ledger: Ledger,
    rates: RateTable,
    today: string,
    choices: ReadonlyArray<SubscriptionChoice>,
    markers: ReadonlyArray<ReminderMarker>,
    plans: ReadonlyArray<Reminder>,
  ) => {
    const ctx = { ...ledger, monthStartDay: ledger.user.monthStartDay, rates };
    const all = subscriptions(transactions, ctx, today, choices, markers, plans);
    const withStatus = (status: Subscription["status"]) =>
      all.items.filter((item) => item.status === status);
    return {
      ...all,
      /** Something is paid for, or was: the figures have something to say. */
      counted: all.items.some((i) => i.status === "active" || i.status === "cancelled"),
      unplanned: all.active.filter((item) => !item.marker).length,
      groups: [
        { title: m.sub_upcoming, items: all.active },
        { title: m.sub_suggested, items: withStatus("suggested") },
        { title: m.sub_cancelled, items: withStatus("cancelled") },
        { title: m.sub_ignored, items: withStatus("ignored") },
      ].filter(({ items }) => items.length > 0),
      /** The purchases a subscription can be named by. */
      purchases: () =>
        transactions.filter((t) => {
          const flow = flowOf(t, ledger.accountsById, ledger.tagsById);
          return (
            t.date <= today &&
            flow?.side === "expense" &&
            !flow.refund &&
            payeeOf(t, ledger.merchantsById)
          );
        }),
    };
  },
);

/** Undefined while it is worked out. */
export function useSubscriptions({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const today = useToday();
  const choices = useSelector(subscriptionChoices.atom);
  const transactions = useTransactions().data;
  const markers = useReminderMarkers().data;
  const plans = useReminders().data;
  const { table } = useRateTable({
    ledger,
    base,
    today,
    first: anniversary(today, -12),
    last: today,
  });
  return (
    transactions &&
    markers &&
    plans &&
    found(transactions, ledger, table, today, choices, markers, plans)
  );
}

/** How often it is paid and when next, or since when it is not. */
export const subscriptionDetail = (item: Subscription, locale: string): string => {
  const date = formatDate(item.nextDate, locale);
  return item.status === "active" || item.status === "suggested"
    ? [
        item.yearly ? m.plan_repeat_year() : m.plan_repeat_month(),
        item.marker ? m.sub_scheduled({ date }) : m.sub_predicted({ date }),
      ].join(" · ")
    : item.status === "cancelled" && item.choice
      ? m.sub_since({ date: formatDate(item.choice.date, locale) })
      : m.sub_ignored();
};

/** Its charges, the last first, each with its price and whether that is another than the one before. */
export const priceHistory = (item: Subscription) =>
  item.history.map((t, i) => {
    const price = chargedFor(t);
    const previous = item.history[i + 1];
    const before = previous && chargedFor(previous);
    return {
      transaction: t,
      price,
      changed:
        before !== undefined &&
        before.instrument === price.instrument &&
        before.units !== price.units,
    };
  });

export function markSubscription(
  item: Subscription,
  status: SubscriptionChoice["status"],
  today: string,
) {
  const rest = subscriptionChoices.atom
    .get()
    .filter((c) => c.payee.toLocaleLowerCase() !== item.key);
  const known = item.history.filter((t) => t.date === today).map((t) => t.id);
  subscriptionChoices.set([...rest, { payee: item.payee, status, date: today, known }]);
}

/** Whoever these purchases were paid to is a subscription. */
export function addSubscriptions(
  purchases: ReadonlyArray<Transaction>,
  ledger: Ledger,
  today: string,
) {
  const byName = new Map(
    subscriptionChoices.atom.get().map((c) => [c.payee.toLocaleLowerCase(), c]),
  );
  for (const t of purchases) {
    const payee = payeeOf(t, ledger.merchantsById);
    if (payee) {
      byName.set(payee.toLocaleLowerCase(), { payee, date: today, status: "active", known: [] });
    }
  }
  subscriptionChoices.set([...byName.values()]);
}
