import { balanceOf } from "#/components/blocks/accounts-panel/lib/panel.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import {
  averageMoney,
  money,
  negate,
  shareOf,
  subtractMoney,
  sumMoney,
  transactionLegs,
  type Money,
} from "#/lib/money.ts";
import { monthRange, type Month } from "#/lib/month.ts";
import { convertAt, dayNumber } from "#/lib/rates.ts";
import { addMonths, repeatOf, scheduleDates } from "#/lib/schedule.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Reminder, ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { isReachable } from "./runway.ts";
import { cashflowByMonth } from "./trends.ts";

export interface ForecastPoint {
  /** Today's actual balances, then the same day of each following month. */
  readonly date: string;
  readonly reach: Money;
  /** What is still owed on open loans, never below zero. */
  readonly debt: Money;
}

export type Crossing =
  | { readonly kind: "no-debt" }
  | { readonly kind: "covered" }
  | { readonly kind: "reaches"; readonly point: ForecastPoint }
  | { readonly kind: "not-yet" };

export interface Forecast {
  readonly points: readonly ForecastPoint[];
  /** Mean change in balance and savings over the selected horizon, including loan payments. */
  readonly monthlyChange: Money;
  readonly history: readonly Month[];
  readonly crossing: Crossing;
}

interface ForecastInput {
  readonly ctx: AnalyticsContext;
  readonly transactions: readonly Transaction[];
  readonly reminders: readonly Reminder[];
  readonly markers: readonly ReminderMarker[];
  /** The same complete months as runway, including those with no unplanned spending. */
  readonly history: readonly Month[];
  readonly months: number;
}

// A saved occurrence owns its date even when skipped, recorded early or moved (a skipped
// marker holds the old slot). One-offs can move without leaving an old slot. Beyond the saved
// calendar, usually a year, expand the rules through the selected horizon.
function pendingPlans(
  { reminders, markers, transactions }: ForecastInput,
  today: string,
  until: string,
) {
  const recorded = new Set(transactions.filter((t) => !t.deleted).map((t) => t.reminderMarker));
  const slots = new Map<string, Set<string>>();
  const plans: { date: string; row: Reminder | ReminderMarker }[] = [];
  for (const marker of markers) {
    const dates = slots.get(marker.reminder) ?? new Set<string>();
    dates.add(marker.date);
    slots.set(marker.reminder, dates);
    if (marker.date <= until && marker.state === "planned" && !recorded.has(marker.id)) {
      plans.push({ date: marker.date, row: marker });
    }
  }
  for (const reminder of reminders) {
    const saved = slots.get(reminder.id);
    if (saved && repeatOf(reminder) === "once") continue;
    for (const date of scheduleDates(reminder, today, until)) {
      if (!saved?.has(date)) plans.push({ date, row: reminder });
    }
  }
  return plans.sort((a, b) => a.date.localeCompare(b.date));
}

// A regular charge may predate the plan (or have been imported without a link). Require
// the same counterparty, account, category, direction, currency and exact amount. A category
// alone would drop unrelated spending, and a one-off should never replace a recurring cost.
function paymentKey(row: Transaction | Reminder): string | null {
  const payee = row.merchant ?? row.payee?.trim().toLowerCase();
  if (!payee || row.incomeAccount !== row.outcomeAccount) return null;
  return JSON.stringify([
    row.incomeAccount,
    row.tag?.[0],
    payee,
    row.incomeInstrument,
    row.income,
    row.outcomeInstrument,
    row.outcome,
  ]);
}

// Limit inferred matches to the frequency of each plan. For example, a second identical
// charge in the same month is still spending outside a monthly subscription.
function cycleOf(r: Reminder, date: string) {
  const months = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
  const step = Math.max(1, r.step ?? 1);
  if (r.interval === "day" || r.interval === "week") {
    const days = dayNumber(date) - dayNumber(r.startDate);
    return Math.floor(days / (step * (r.interval === "week" ? 7 : 1)));
  }
  return Math.floor(
    (months(date) - months(r.startDate)) / (step * (r.interval === "year" ? 12 : 1)),
  );
}

function otherCashflow({ ctx, transactions, reminders, history }: ForecastInput) {
  const first = history[0];
  const last = history.at(-1);
  if (!first || !last) return null;
  const { from } = monthRange(first, ctx.monthStartDay);
  const { to } = monthRange(last, ctx.monthStartDay);
  const regular = new Map<string, Reminder[]>();
  for (const reminder of reminders) {
    if (repeatOf(reminder) === "once" || (reminder.endDate && reminder.endDate < ctx.rates.today))
      continue;
    const key = paymentKey(reminder);
    if (key) regular.set(key, [...(regular.get(key) ?? []), reminder]);
  }
  const used = new Map<string, number>();
  const takeSlot = (t: Transaction) => {
    const key = paymentKey(t);
    if (!key) return false;
    return regular.get(key)?.some((r) => {
      const slot = `${r.id}/${cycleOf(r, t.date)}`;
      const count = used.get(slot) ?? 0;
      if (count >= (r.points?.length || 1)) return false;
      used.set(slot, count + 1);
      return true;
    });
  };
  const rows = transactions.filter((t) => !t.deleted && t.date >= from && t.date < to);
  // Explicit links get first claim on a cycle regardless of transaction order.
  for (const t of rows) if (t.reminderMarker !== null) takeSlot(t);
  const other = rows.filter((t) => t.reminderMarker === null && !takeSlot(t));
  const flows = cashflowByMonth(other, history, ctx);
  return averageMoney(
    ctx.rates.base,
    flows.map((f) => f.kept),
  );
}

export function forecastOf(input: ForecastInput): Forecast | null {
  const { ctx, history, months } = input;
  const { today, base } = ctx.rates;
  const plans = pendingPlans(input, today, addMonths(today, months));
  const other = otherCashflow(input);
  if (!other && !plans.length) return null;

  // History uses each transaction's own date. Future balances and plans use today's rates.
  const current = (value: Money) => convertAt(value, today, ctx.rates).money;
  const accounts = [...ctx.accountsById.values()];
  const reachable = accounts.filter((a) => isReachable(a) && accountGroup(a) !== "loans");
  const ids = new Set(reachable.map((a) => a.id));
  const loans = new Map<string, Money>();
  for (const account of accounts) {
    if (account.archive || accountGroup(account) !== "loans") continue;
    const owed = negate(balanceOf(account));
    loans.set(account.id, owed.units > 0 ? owed : money(0, account.instrument));
  }
  const debt = () => sumMoney(base, [...loans.values()].map(current));
  let reach = sumMoney(
    base,
    reachable.map((account) => current(balanceOf(account))),
  );
  const now = { date: today, reach, debt: debt() };
  const points = [now];
  const changes: Money[] = [];
  let next = 0;
  for (let i = 1; i <= months; i++) {
    const date = addMonths(today, i);
    const delta = other ? [other] : [];
    // Include overdue and today's unpaid operations once, after the actual opening balance.
    while (plans[next] && plans[next].date <= date) {
      const { row } = plans[next++];
      const into = ids.has(row.incomeAccount);
      const from = ids.has(row.outcomeAccount);
      const { income, outcome } = transactionLegs(row);
      if (row.incomeAccount === row.outcomeAccount) {
        if (into) delta.push(current(income), negate(current(outcome)));
        continue;
      }

      // Settle each loan in its own currency. Cap the paying leg in the same proportion
      // when the last instalment is smaller, even for a cross-currency transfer.
      let spent = outcome;
      const owed = loans.get(row.incomeAccount);
      if (owed) {
        if (owed.units <= 0 || income.units <= 0) continue;
        const paid = income.units > owed.units ? owed : income;
        loans.set(row.incomeAccount, subtractMoney(owed, paid));
        if (paid.units < income.units) {
          spent = { ...outcome, units: shareOf(outcome.units, paid.units, income.units) };
        }
      }
      const borrowed = loans.get(row.outcomeAccount);
      if (borrowed) loans.set(row.outcomeAccount, sumMoney(borrowed.instrument, [borrowed, spent]));
      if (into !== from) delta.push(into ? current(income) : negate(current(spent)));
    }
    const change = sumMoney(base, delta);
    changes.push(change);
    reach = sumMoney(base, [reach, change]);
    points.push({ date, reach, debt: debt() });
  }

  const opened = points.findIndex((p) => p.debt.units > 0);
  const first = points.find((p, index) => index >= opened && p.reach.units >= p.debt.units);
  const crossing: Crossing =
    opened === -1
      ? { kind: "no-debt" }
      : first === now
        ? { kind: "covered" }
        : first
          ? { kind: "reaches", point: first }
          : { kind: "not-yet" };
  return {
    points,
    monthlyChange: averageMoney(base, changes) ?? money(0, base),
    history,
    crossing,
  };
}
