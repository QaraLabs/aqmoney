import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import { balanceHistory } from "@aqmoney/core/lib/ledger.ts";
import { money, transactionLegs } from "@aqmoney/core/lib/money.ts";
import type { Units } from "@aqmoney/core/lib/money.ts";
import { convertAt, dayNumber, eachDay, shiftDate } from "@aqmoney/core/lib/rates.ts";
import { addMonths } from "@aqmoney/core/lib/schedule.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { isInterest } from "../../net-worth/-lib/savings.ts";
import { upcoming } from "./plan.ts";

// What the savings earn (DESIGN.md, Projections), each account by the best that is known of it: the interest the
// reader has planned, which already says what a renewed or a new deposit pays; then the rate on the account; then,
// for a deposit whose term is over or that has no rate, the interest it was really paid.

/** How many of the last payments say what an account pays now. */
const LAST_PAYMENTS = 5;

interface Payment {
  readonly interest: Units;
  /** The account's balance added up over every day until this payment. */
  readonly held: number;
}

/**
 * What an account pays a month, as a share of its balance: each payment against what was held since the one
 * before. The middle one of the last few, so a payment some days late or a correction does not count as a rate.
 */
function rateOf(payments: ReadonlyArray<Payment>): number | undefined {
  const found = payments
    .flatMap(({ interest, held }, i) => {
      const before = payments[i - 1];
      return before && held > before.held ? [(interest / (held - before.held)) * (365 / 12)] : [];
    })
    .slice(-LAST_PAYMENTS)
    .sort((a, b) => a - b);
  return found[Math.floor(found.length / 2)];
}

/** When a deposit's term is over; undefined for an account without a term. */
function termEnd({ startDate, endDateOffset, endDateOffsetInterval }: Account) {
  if (!startDate || !endDateOffset) {
    return undefined;
  }
  switch (endDateOffsetInterval) {
    case "day":
      return shiftDate(startDate, endDateOffset);
    case "week":
      return shiftDate(startDate, endDateOffset * 7);
    case "month":
      return addMonths(startDate, endDateOffset);
    case "year":
      return addMonths(startDate, endDateOffset * 12);
    default:
      return undefined;
  }
}

/** The rate of the interest an account was really paid after `since`. */
function receivedRate(
  account: Account,
  transactions: ReadonlyArray<Transaction>,
  interestTags: ReadonlySet<string>,
  since: string,
  today: string,
): number | undefined {
  const days = eachDay(since, today);
  const balances = balanceHistory([account], transactions, days).get(account.id) ?? [];
  const paid = new Map<string, Units>();
  for (const t of transactions) {
    const own = t.incomeAccount === account.id && t.outcomeAccount === account.id;
    if (!t.deleted && own && t.income > t.outcome && isInterest(t, account, interestTags)) {
      paid.set(t.date, (paid.get(t.date) ?? 0) + transactionLegs(t).income.units);
    }
  }
  let held = 0;
  return rateOf(
    days.flatMap((day, i) => {
      // a payment is for the days before its own
      const interest = paid.get(day);
      const payment = interest === undefined ? [] : [{ interest, held }];
      held += Math.max(balances[i]?.units ?? 0, 0);
      return payment;
    }),
  );
}

/** What the savings earn in each month from today, as a share of what they hold. */
export function savingsRates({
  accounts,
  transactions,
  markers,
  ctx,
  interestTags,
  today,
  months,
}: {
  accounts: ReadonlyArray<Account>;
  transactions: ReadonlyArray<Transaction>;
  markers: ReadonlyArray<ReminderMarker>;
  ctx: AnalyticsContext;
  interestTags: ReadonlySet<string>;
  today: string;
  /** How far to look. */
  months: number;
}): Array<number> {
  const ends = Array.from({ length: months + 1 }, (_, i) => dayNumber(addMonths(today, i)));
  const operations = upcoming(markers, transactions, today, ctx.monthStartDay);
  const earned = Array.from({ length: months }, () => 0);
  const held = Array.from({ length: months }, () => 0);

  for (const account of accounts) {
    if (account.archive || accountGroup(account) !== "savings") {
      continue;
    }
    const own = operations.filter(
      (o) => o.incomeAccount === account.id || o.outcomeAccount === account.id,
    );
    const inBase = (units: Units) =>
      convertAt({ units, instrument: account.instrument }, today, ctx.rates).money.units;
    let balance = money(account.balance, account.instrument).units;
    let next = 0;
    let days = 0;
    const payments: Array<Payment> = [];
    // the month's average balance as planned, and the interest planned in it
    const planned = Array.from({ length: months }, (_, month) => {
      const [from = 0, to = 0] = [ends[month], ends[month + 1]];
      let [weighed, interest, day] = [0, 0, from];
      for (let o = own[next]; o && dayNumber(o.date) <= to; o = own[++next]) {
        const date = Math.max(dayNumber(o.date), from);
        weighed += Math.max(balance, 0) * (date - day);
        days += Math.max(balance, 0) * (date - day);
        day = date;
        const legs = transactionLegs(o);
        const [into, out] = [o.incomeAccount === account.id, o.outcomeAccount === account.id];
        const change = (into ? legs.income.units : 0) - (out ? legs.outcome.units : 0);
        balance += change;
        if (into && out && change > 0 && isInterest(o, account, interestTags)) {
          interest += change;
          payments.push({ interest: change, held: days });
        }
      }
      weighed += Math.max(balance, 0) * (to - day);
      days += Math.max(balance, 0) * (to - day);
      return { average: weighed / Math.max(to - from, 1), interest };
    });

    const last = planned.map(({ interest }) => interest > 0).lastIndexOf(true);
    const end = termEnd(account);
    const stated = (account.percent ?? 0) / 1200;
    // the rate on a deposit says nothing of what came after its term
    const since = end && end < today ? end : stated > 0 ? undefined : addMonths(today, -12);
    // a single planned payment may be for a month or for the whole term, so it says no rate
    const usual =
      rateOf(payments) ??
      (since === undefined
        ? undefined
        : receivedRate(account, transactions, interestTags, since, today)) ??
      stated;
    for (const [month, { average, interest }] of planned.entries()) {
      held[month] = (held[month] ?? 0) + inBase(average);
      earned[month] = (earned[month] ?? 0) + inBase(month <= last ? interest : average * usual);
    }
  }
  return earned.map((units, month) => {
    const balance = held[month] ?? 0;
    return balance > 0 ? units / balance : 0;
  });
}
