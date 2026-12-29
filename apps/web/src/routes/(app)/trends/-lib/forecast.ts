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
import { convertAt, dateOfDay, dayNumber, shiftDate } from "#/lib/rates.ts";
import { addMonths, HORIZON_DAYS, repeatOf, scheduleDates } from "#/lib/schedule.ts";
import { accountGroup, type Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Reminder, ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { isReachable } from "./runway.ts";
import { cashflowByMonth } from "./trends.ts";

export interface ForecastPoint {
  /** Monthly snapshots and the dates of planned income. */
  readonly date: string;
  readonly reach: Money;
  /** What is still owed on open loans, never below zero. */
  readonly debt: Money;
}

export type Crossing =
  | { readonly kind: "no-debt" }
  | {
      readonly kind: "covered" | "reaches";
      readonly point: ForecastPoint;
      readonly minimum: Money;
      readonly through: string;
    }
  | { readonly kind: "not-yet" };

export interface Forecast {
  readonly points: readonly ForecastPoint[];
  /** Mean change in balance and savings over the selected horizon, including loan payments. */
  readonly monthlyChange: Money;
  readonly history: readonly Month[];
  readonly crossing: Crossing;
  /** Whether a loan's debt is its early payoff, below the instalments left. */
  readonly early: boolean;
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
  const plans: { date: string; reminder: string; row: Reminder | ReminderMarker }[] = [];
  for (const marker of markers) {
    const dates = slots.get(marker.reminder) ?? new Set<string>();
    dates.add(marker.date);
    slots.set(marker.reminder, dates);
    if (marker.date <= until && marker.state === "planned" && !recorded.has(marker.id)) {
      plans.push({ date: marker.date, reminder: marker.reminder, row: marker });
    }
  }
  for (const reminder of reminders) {
    const saved = slots.get(reminder.id);
    if (saved && repeatOf(reminder) === "once") continue;
    for (const date of scheduleDates(reminder, today, until)) {
      if (!saved?.has(date)) plans.push({ date, reminder: reminder.id, row: reminder });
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

// Income categories the plans already fill: scheduled in two or more months. Past income there
// (an earlier salary, another employer) is replaced by the plan, not added to it. A single
// planned bonus does not count.
function plannedIncome(plans: ReturnType<typeof pendingPlans>) {
  const months = new Map<string, Set<string>>();
  for (const { date, row } of plans) {
    const category = row.tag?.[0];
    if (!category || row.income <= 0 || row.outcome !== 0) continue;
    months.set(category, (months.get(category) ?? new Set()).add(date.slice(0, 7)));
  }
  return new Set([...months].filter(([, m]) => m.size > 1).map(([category]) => category));
}

// ZenMoney keeps a loan's balance either as the principal or with all the interest still to come.
// The second is about the instalments left to the end of the term, the first well below them.
// Only then is paying off early cheaper: the instalments' value on that day, interest accruing
// daily over a 360-day year, as Kazakh bank schedules count it.
function payoffOf(loan: Account, reminders: readonly Reminder[], today: string) {
  const { percent, startDate, endDateOffset: offset, endDateOffsetInterval: unit } = loan;
  if (!percent || !startDate || !offset || (unit !== "month" && unit !== "year")) return null;
  const plan = reminders.find(
    (r) => r.incomeAccount === loan.id && r.outcomeAccount !== loan.id && repeatOf(r) !== "once",
  );
  if (!plan) return null;
  const end = addMonths(startDate, unit === "year" ? offset * 12 : offset);
  const dates = scheduleDates(plan, today, end);
  const payment = transactionLegs(plan).income.units;
  const daily = 1 + percent / 36_000;
  const value = (from: string, total: number) => {
    let rest = total;
    let sum = 0;
    for (const date of dates) {
      if (date <= from) continue;
      const paid = Math.min(rest, payment);
      sum += paid / daily ** (dayNumber(date) - dayNumber(from));
      rest -= paid;
    }
    return Math.round(sum + rest);
  };
  const owed = -balanceOf(loan).units;
  const instalments = dates.length * payment;
  const principal = value(today, instalments);
  if (owed <= 0 || Math.abs(owed - instalments) >= Math.abs(owed - principal)) return null;
  return value;
}

function otherCashflow(
  { ctx, transactions, reminders, history }: ForecastInput,
  planned: ReadonlySet<string>,
) {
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
  const other = rows.filter(
    (t) =>
      t.reminderMarker === null &&
      !takeSlot(t) &&
      !(planned.has(t.tag?.[0] ?? "") && t.income > 0 && t.outcome === 0),
  );
  const flows = cashflowByMonth(other, history, ctx);
  return averageMoney(
    ctx.rates.base,
    flows.map((f) => f.kept),
  );
}

// The average belongs to a whole forecast month. Differencing cumulative shares keeps
// the monthly total exact, including across February and the 31st.
function* forecastDays(today: string, through: string, average: Money) {
  const last = dayNumber(through);
  let start = dayNumber(today);
  yield { date: today, monthly: false, change: money(0, average.instrument) };
  for (let month = 1; start < last; month++) {
    const end = dayNumber(addMonths(today, month));
    let accrued = money(0, average.instrument);
    for (let day = start + 1; day <= Math.min(end, last); day++) {
      const share = { ...average, units: shareOf(average.units, day - start, end - start) };
      yield { date: dateOfDay(day), monthly: day === end, change: subtractMoney(share, accrued) };
      accrued = share;
    }
    start = end;
  }
}

interface PayoffDay {
  readonly date: string;
  readonly payday: boolean;
  /** Change if the loans had already been paid off. */
  readonly change: Money;
  readonly candidate?: ForecastPoint;
}

function firstPayoff(days: readonly PayoffDay[], now: ForecastPoint): Crossing {
  let trial:
    | { point: ForecastPoint; remaining: Money; minimum: Money; through: string }
    | undefined;
  for (const { date, payday, change, candidate } of days) {
    if (trial && payday) break;
    if (trial) {
      trial.remaining = sumMoney(change.instrument, [trial.remaining, change]);
      if (trial.remaining.units < 0) trial = undefined;
      else {
        if (trial.remaining.units < trial.minimum.units) trial.minimum = trial.remaining;
        trial.through = date;
      }
    }
    if (!trial && candidate) {
      const remaining = subtractMoney(candidate.reach, candidate.debt);
      if (remaining.units >= 0)
        trial = { point: candidate, remaining, minimum: remaining, through: date };
    }
  }
  if (!trial) return { kind: "not-yet" };
  const { point, minimum, through } = trial;
  const covered =
    point.date === now.date && now.debt.units > 0 && now.reach.units >= now.debt.units;
  return { kind: covered ? "covered" : "reaches", point, minimum, through };
}

export function forecastOf(input: ForecastInput): Forecast | null {
  const { ctx, history, months } = input;
  const { today, base } = ctx.rates;
  const until = addMonths(today, months);
  // The last payday on the chart still needs to cover bills beyond its right edge.
  const plans = pendingPlans(input, today, shiftDate(until, HORIZON_DAYS));
  const visible = plans.filter((p) => p.date <= until);
  const other = otherCashflow(input, plannedIncome(visible));
  if (!other && !visible.length) return null;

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
  const payoffs = new Map(
    accounts.flatMap((a) => {
      const value = loans.has(a.id) ? payoffOf(a, input.reminders, today) : null;
      return value ? [[a.id, value] as const] : [];
    }),
  );
  const debt = (date: string) =>
    sumMoney(
      base,
      [...loans].map(([id, owed]) => {
        const payoff = payoffs.get(id);
        return current(payoff ? { ...owed, units: payoff(date, owed.units) } : owed);
      }),
    );
  let reach = sumMoney(
    base,
    reachable.map((account) => current(balanceOf(account))),
  );
  const now = { date: today, reach, debt: debt(today) };
  const points = [now];
  const recurring = new Set(input.reminders.filter((r) => repeatOf(r) !== "once").map((r) => r.id));
  const paydays = new Set(
    plans
      .filter(
        ({ date, reminder, row }) =>
          date >= today &&
          recurring.has(reminder) &&
          row.incomeAccount === row.outcomeAccount &&
          ids.has(row.incomeAccount) &&
          row.income > 0 &&
          row.outcome === 0,
      )
      .map(({ date }) => date),
  );
  const nextPayday = [...paydays].find((date) => date > until);
  const through = nextPayday ? shiftDate(nextPayday, -1) : until;
  const beforePaydays = new Set([...paydays].map((date) => shiftDate(date, -1)));
  const days: PayoffDay[] = [];
  const changes: Money[] = [];
  let opening = reach;
  let next = 0;
  let opened = now.debt.units > 0;
  for (const { date, monthly, change } of forecastDays(today, through, other ?? money(0, base))) {
    const delta = [change];
    const repayments: Money[] = [];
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
      if (into !== from) {
        const amount = into ? current(income) : negate(current(spent));
        delta.push(amount);
        if (owed && from) repayments.push(negate(amount));
      }
    }
    reach = sumMoney(base, [reach, ...delta]);
    const payday = paydays.has(date);
    let candidate: ForecastPoint | undefined;
    if (date <= until) {
      if (monthly) {
        changes.push(subtractMoney(reach, opening));
        opening = reach;
      }
      // Show both sides of a payday jump. Without a known payday keep monthly estimates.
      if (date === today || monthly || (loans.size && (payday || beforePaydays.has(date)))) {
        const point = { date, reach, debt: debt(date) };
        if (date !== today) points.push(point);
        const eligible = date === today ? opened || payday : payday || (monthly && !paydays.size);
        opened ||= point.debt.units > 0;
        if (opened && eligible) candidate = point;
      }
    }
    // Do not charge instalments again after a hypothetical early payoff.
    days.push({ date, payday, change: sumMoney(base, [...delta, ...repayments]), candidate });
  }
  const crossing: Crossing = opened ? firstPayoff(days, now) : { kind: "no-debt" };
  if (crossing.kind === "reaches" && crossing.point.date === today) points[0] = crossing.point;
  return {
    points,
    monthlyChange: averageMoney(base, changes) ?? money(0, base),
    history,
    crossing,
    early: payoffs.size > 0,
  };
}
