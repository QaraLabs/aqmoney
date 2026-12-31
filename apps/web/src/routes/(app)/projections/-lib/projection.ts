import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import { balanceHistory, flowOf } from "@aqmoney/core/lib/ledger.ts";
import { medianMoney, sumMoney, transactionLegs } from "@aqmoney/core/lib/money.ts";
import type { Money, Units } from "@aqmoney/core/lib/money.ts";
import { monthOf, monthsBetween, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { convertAt, eachDay, noteOf, shiftDate } from "@aqmoney/core/lib/rates.ts";
import type { RateNote } from "@aqmoney/core/lib/rates.ts";
import { addMonths } from "@aqmoney/core/lib/schedule.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { isInterest } from "../../net-worth/-lib/savings.ts";

// Where the money goes from here (DESIGN.md, Projections). One measure: what is on the accounts and in the
// savings, which is what can be lived on. The past year gives what is left each month and how much that
// varies, or the reader's plan does (plan.ts); the future is today's money plus what is left, what the savings
// earn and the reader's own events.
// Exchange rates stay at today's: guessing them would only widen the range with something nobody knows.

const PAST_MONTHS = 12;
/** Fewer whole months than this say nothing of the next ones. */
export const LEAST_MONTHS = 3;

export interface PastMoney {
  /** The past year's days, today last. */
  readonly dates: ReadonlyArray<string>;
  /** What the accounts and savings held at the end of each. */
  readonly total: ReadonlyArray<Money>;
  readonly savings: Money;
  /** What each whole month left: money in less money out, a loan's repayment included; interest is apart. */
  readonly left: ReadonlyArray<Money>;
  /** How far each of them was from the usual one, in income and expenses alone. */
  readonly swings: ReadonlyArray<Money>;
  /** What the savings earned in a year, as a share of what they held; 0 when it is not known. */
  readonly growth: number;
  readonly rates: RateNote;
}

export function pastMoney({
  accounts,
  transactions,
  ctx,
  interestTags,
  today,
  first,
}: {
  /** Every account, archived too. */
  accounts: ReadonlyArray<Account>;
  transactions: ReadonlyArray<Transaction>;
  ctx: AnalyticsContext;
  interestTags: ReadonlySet<string>;
  today: string;
  /** The first day anything happened. */
  first: string;
}): PastMoney {
  const { rates, monthStartDay } = ctx;
  const held = accounts.filter((a) => ["accounts", "savings"].includes(accountGroup(a)));
  const groups = new Map(held.map((a) => [a.id, accountGroup(a)]));
  const yearAgo = addMonths(today, -PAST_MONTHS);
  const dates = eachDay(first > yearAgo ? first : yearAgo, today);

  const total = dates.map(() => 0);
  const saved = dates.map(() => 0);
  const notes: Array<RateNote> = [];
  for (const [id, native] of balanceHistory(held, transactions, dates)) {
    const valued = native.map((balance, i) => convertAt(balance, dates[i] ?? today, rates));
    notes.push(noteOf(valued.filter((v) => v.source.units !== 0)));
    for (const [i, { money }] of valued.entries()) {
      total[i] = (total[i] ?? 0) + money.units;
      if (groups.get(id) === "savings") {
        saved[i] = (saved[i] ?? 0) + money.units;
      }
    }
  }

  const running = monthOf(today, monthStartDay);
  // the month of the first transaction is not whole
  const opens = [shiftMonth(running, -PAST_MONTHS), shiftMonth(monthOf(first, monthStartDay), 1)]
    .sort()
    .at(-1);
  const whole = opens && opens < running ? monthsBetween(opens, shiftMonth(running, -1)) : [];
  const byMonth = new Map<Month, number>(whole.map((month) => [month, 0]));
  const flows = new Map(byMonth);
  let earned = 0;
  for (const t of transactions) {
    const [to, from] = [groups.get(t.incomeAccount ?? ""), groups.get(t.outcomeAccount ?? "")];
    // a move between two of these accounts leaves the total as it was
    if (t.deleted || t.date > today || (to && from && t.incomeAccount !== t.outcomeAccount)) {
      continue;
    }
    const legs = transactionLegs(t);
    const units =
      (to ? convertAt(legs.income, t.date, rates).money.units : 0) -
      (from ? convertAt(legs.outcome, t.date, rates).money.units : 0);
    const account = ctx.accountsById.get(t.incomeAccount ?? "");
    if (units > 0 && to === "savings" && isInterest(t, account, interestTags)) {
      earned += t.date > yearAgo ? units : 0;
      continue;
    }
    const month = monthOf(t.date, monthStartDay);
    const sum = byMonth.get(month);
    if (sum !== undefined) {
      byMonth.set(month, sum + units);
      // what was bought on credit is spent in its month too, though the money leaves with the repayments
      const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
      if (flow) {
        const moved = convertAt(flow.amount, t.date, rates).money.units;
        flows.set(month, (flows.get(month) ?? 0) + (flow.side === "income" ? moved : -moved));
      }
    }
  }
  const average = saved.reduce((sum, units) => sum + units, 0) / Math.max(saved.length, 1);
  const year = saved.length / 365;
  const inBase = (units: number): Money => ({ units, instrument: rates.base });
  const usual = medianMoney(rates.base, [...flows.values()].map(inBase))?.units ?? 0;
  return {
    dates,
    total: total.map(inBase),
    savings: inBase(saved.at(-1) ?? 0),
    left: [...byMonth.values()].map(inBase),
    swings: [...flows.values()].map((units) => inBase(units - usual)),
    growth: average > 0 && year > 0 ? Math.max(earned / average / year, 0) : 0,
    rates: noteOf(notes),
  };
}

// ---- plans ----

/** Something the reader expects: a raise, a purchase, the end of a loan. Never leaves this device. */
export interface Plan {
  readonly id: string;
  readonly name: string;
  /** Signed: positive is money in. In the currency it was typed in. */
  readonly amount: Money;
  /** Once in this month, or every month from it on. */
  readonly month: Month;
  readonly repeat: "once" | "month";
  /** Counted in the projection. */
  readonly on: boolean;
}

/** What a plan has brought by `months` from now, in the plan's own units. */
function broughtBy(plan: Plan, now: Month, months: number): Units {
  const starts = monthsApart(now, plan.month);
  if (plan.repeat === "once") {
    // one whose month went by has already happened, or did not
    return starts >= 0 && months >= Math.max(starts, 1) ? plan.amount.units : 0;
  }
  return Math.max(months - Math.max(starts, 1) + 1, 0) * plan.amount.units;
}

export function monthsApart(from: Month, to: Month): number {
  const [start = 0, end = 0] = [from, to].map(
    (month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)),
  );
  return end - start;
}

// ---- the range ----

const PATHS = 2000;
/** The range holds eight outcomes of ten, and the inner one five. */
const BOUNDS = { low: 0.1, innerLow: 0.25, innerHigh: 0.75, high: 0.9 } as const;

/** The same numbers each time (mulberry32), so the range does not flicker between renders. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** How far below and above the expected amount the range goes after each month; all start at 0. */
export type Spread = Record<keyof typeof BOUNDS, ReadonlyArray<number>>;

/** How far each month was from their average. */
export function fromAverage(left: ReadonlyArray<Money>): Array<Money> {
  const average = left.reduce((sum, m) => sum + m.units, 0) / Math.max(left.length, 1);
  return left.map((m) => ({ ...m, units: m.units - average }));
}

/**
 * How far off the expected amount can be after each month, if the months to come vary as the past ones did
 * (`swings`): many futures, each made of past months drawn at random. It does not depend on what is left each
 * month, so moving that moves the whole range at once.
 */
export function spreadOf(swings: ReadonlyArray<Money>, months: number): Spread {
  const off = swings.map((m) => m.units);
  const random = seeded(20_260_101);
  const paths = new Float64Array(PATHS);
  const spread = { low: [0], innerLow: [0], innerHigh: [0], high: [0] };
  for (let month = 1; month <= months; month++) {
    for (let path = 0; path < PATHS; path++) {
      paths[path] = (paths[path] ?? 0) + (off[Math.floor(random() * off.length)] ?? 0);
    }
    const sorted = Float64Array.from(paths).sort();
    const at = (share: number) => sorted[Math.floor(PATHS * share)] ?? 0;
    // the expected amount is always inside, however lopsided the past months were
    spread.low.push(Math.min(at(BOUNDS.low), 0));
    spread.innerLow.push(Math.min(at(BOUNDS.innerLow), 0));
    spread.innerHigh.push(Math.max(at(BOUNDS.innerHigh), 0));
    spread.high.push(Math.max(at(BOUNDS.high), 0));
  }
  return spread;
}

// ---- the projection ----

export interface Assumptions {
  /** Left in each month from today. */
  readonly left: ReadonlyArray<Money>;
  /** What the savings earn in a year, 0.1 for 10%; what they earn stays in them. */
  readonly growth: number;
  /** What is left goes into the savings; otherwise only what they hold today earns. */
  readonly saves: boolean;
  /** Only the ones that count, in the projection's currency. */
  readonly plans: ReadonlyArray<Plan>;
}

export interface ProjectedMonth {
  /** Months from today; 0 is today. */
  readonly month: number;
  readonly date: string;
  readonly expected: Money;
  readonly low: Money;
  readonly innerLow: Money;
  readonly innerHigh: Money;
  readonly high: Money;
  /** How much more is expected for each unit more left in every month. */
  readonly gain: number;
}

export function project(
  past: PastMoney,
  { left, growth, saves, plans }: Assumptions,
  spread: Spread,
  { today, now }: { today: string; now: Month },
): Array<ProjectedMonth> {
  const opening = past.total.at(-1) ?? past.savings;
  const rate = (1 + growth) ** (1 / 12);
  const brought = (month: number) =>
    plans.reduce((sum, plan) => sum + broughtBy(plan, now, month), 0);
  let expected = opening.units;
  let savings = Math.max(past.savings.units, 0);
  let gain = 0;
  const inBase = (units: number): Money => ({
    units: Math.round(units),
    instrument: opening.instrument,
  });
  return [null, ...left].map((kept, month) => {
    if (kept) {
      const added = kept.units + brought(month) - brought(month - 1);
      const earned = savings * (rate - 1);
      expected += added + earned;
      savings = Math.max(savings + earned + (saves ? added : 0), 0);
      gain = saves ? gain * rate + 1 : month;
    }
    return {
      month,
      date: addMonths(today, month),
      expected: inBase(expected),
      low: inBase(expected + (spread.low[month] ?? 0)),
      innerLow: inBase(expected + (spread.innerLow[month] ?? 0)),
      innerHigh: inBase(expected + (spread.innerHigh[month] ?? 0)),
      high: inBase(expected + (spread.high[month] ?? 0)),
      gain,
    };
  });
}

/** An amount nobody can know to the tenge, as it is said: three figures of it. */
export const about = (value: Money): Money => ({
  ...value,
  units: Number(value.units.toPrecision(3)),
});

/** What would have to be left each month for the amount expected in the last month to be `units`. */
export function leftFor(units: Units, last: ProjectedMonth, left: Money): Money {
  return {
    ...left,
    units: left.units + Math.round((units - last.expected.units) / Math.max(last.gain, 1)),
  };
}

/** When the expected amount first reaches `units`, in months from today; null when it does not. */
export function reaches(months: ReadonlyArray<ProjectedMonth>, units: Units): number | null {
  const opens = months[0]?.expected.units ?? 0;
  const rising = units > opens;
  for (const [i, { expected }] of months.entries()) {
    if (i > 0 && (rising ? expected.units >= units : expected.units <= units)) {
      const before = months[i - 1]?.expected.units ?? 0;
      return i - 1 + (units - before) / (expected.units - before);
    }
  }
  return null;
}

// ---- months of living ----

const MILESTONES = [3, 6, 12, 18, 24, 36, 48, 60, 84, 120, 180, 240, 360, 480, 600];
const DAYS_IN_MONTH = 365.25 / 12;

/** The round lengths of living that lie between two amounts, at most `most` of them, the first always kept. */
export function milestones(
  from: Units,
  to: Units,
  living: Units,
  most: number,
): Array<{ readonly months: number; readonly units: Units }> {
  if (living <= 0) {
    return [];
  }
  const all = MILESTONES.flatMap((months) => {
    const units = months * living;
    return units > from && units < to ? [{ months, units }] : [];
  });
  if (all.length <= most) {
    return all;
  }
  const step = (all.length - 1) / Math.max(most - 1, 1);
  return Array.from({ length: most }, (_, i) => all[Math.floor(i * step)]).flatMap((m) => m ?? []);
}

export type DotUnit = "day" | "week" | "month";

/** Covered by today's money, added by the expected money, or covered today and gone by then. */
export type RunwayDot = "now" | "later" | "lost";

export interface RunwayBlock {
  /** The month, or the year, it stands for: its first day. */
  readonly start: string;
  readonly dots: ReadonlyArray<RunwayDot>;
}

export interface Runway {
  /** What one dot is. */
  readonly unit: DotUnit;
  readonly blocks: ReadonlyArray<RunwayBlock>;
}

/** Days in what a dot is, and the date of the dot at a place, counted from 1. */
const DOTS: Record<DotUnit, { days: number; dateAt: (today: string, place: number) => string }> = {
  day: { days: 1, dateAt: (today, place) => shiftDate(today, place) },
  week: { days: 7, dateAt: (today, place) => shiftDate(today, place * 7) },
  month: { days: DAYS_IN_MONTH, dateAt: addMonths },
};
const MOST_DAYS = 366 * 50;

const kindOf = (place: number, now: number, later: number): RunwayDot =>
  place > now ? "later" : place > later ? "lost" : "now";

/**
 * The days today's money covers from tomorrow on, then those the expected money adds, a dot each, in blocks by
 * calendar month. Past three years a dot is a week and a block a calendar year, and past fifteen a dot is a month.
 */
export function runway(today: string, now: number, later: number): Runway {
  const days = Math.min(Math.max(now, later), MOST_DAYS);
  const unit: DotUnit = days <= 366 * 3 ? "day" : days <= 366 * 15 ? "week" : "month";
  const { days: size, dateAt } = DOTS[unit];
  const count = (of: number) => Math.floor(of / size);
  const blocks: Array<{ start: string; dots: Array<RunwayDot> }> = [];
  for (let place = 1; place <= count(days); place++) {
    const date = dateAt(today, place);
    const start = unit === "day" ? `${date.slice(0, 7)}-01` : `${date.slice(0, 4)}-01-01`;
    if (blocks.at(-1)?.start !== start) {
      blocks.push({ start, dots: [] });
    }
    blocks.at(-1)?.dots.push(kindOf(place, count(now), count(later)));
  }
  return { unit, blocks };
}

// ---- what is worth trying ----

export interface LoanEnd {
  readonly account: Account;
  /** What stops being paid each month, in the loan's currency. */
  readonly payment: Money;
  /** The first month without it. */
  readonly month: Month;
}

/** When each loan is repaid at the pace of its last payment, so its end can be put in as a plan. */
export function loanEnds(
  accounts: ReadonlyArray<Account>,
  transactions: ReadonlyArray<Transaction>,
  now: Month,
): Array<LoanEnd> {
  return accounts.flatMap((account) => {
    if (account.archive || accountGroup(account) !== "loans" || account.balance >= 0) {
      return [];
    }
    const last = transactions
      .filter(
        (t) =>
          !t.deleted &&
          t.incomeAccount === account.id &&
          t.outcomeAccount !== account.id &&
          t.income,
      )
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!last) {
      return [];
    }
    const payment = sumMoney(account.instrument, [transactionLegs(last).income]);
    const owed = transactionLegs({ ...last, income: -account.balance }).income;
    return [
      { account, payment, month: shiftMonth(now, Math.ceil(owed.units / payment.units) + 1) },
    ];
  });
}
