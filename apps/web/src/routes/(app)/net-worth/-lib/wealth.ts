import { isInterest } from "@aqmoney/core/lib/interest.ts";
import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import { balanceHistory, flowOf } from "@aqmoney/core/lib/ledger.ts";
import { ratio, sumMoney, transactionLegs } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthOf, unitStart } from "@aqmoney/core/lib/month.ts";
import type { Month, PeriodUnit } from "@aqmoney/core/lib/month.ts";
import { convertAt, convertLeg, eachDay, noteOf, shiftDate } from "@aqmoney/core/lib/rates.ts";
import type { RateNote } from "@aqmoney/core/lib/rates.ts";
import type { Account, AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { writeOffs } from "./savings.ts";
import type { Period } from "./savings.ts";

// Net worth by day, with what moved it (DESIGN.md, Net worth): the numbers behind the block's charts. One
// pass over the period gives every day's total and that day's income, expenses, interest and rate change, so
// a chart sums any stretch of days by adding, and the steps always come to the difference exactly:
// the exchange-rate change is the residual, as in the savings waterfall (`savings.ts`).

/** What moves net worth, in the order the charts step through it. */
export const CHANGE_KINDS = [
  "income",
  "expenses",
  "interest",
  "archived",
  "exchange-rate",
] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

/** Money between two of the reader's own accounts: no change to net worth, but to where it is. */
export interface Move {
  readonly day: number;
  readonly from: string;
  readonly to: string;
  /** What left the first, positive; at the transfer's own rate when a side is in the shown currency. */
  readonly value: Money;
}

export interface WealthDays {
  /** The evening before the period, then each of its days. */
  readonly dates: ReadonlyArray<string>;
  /** Net worth at the end of each day. */
  readonly total: ReadonlyArray<Money>;
  /** Each account's value at the end of each day; accounts that held nothing all period are left out. */
  readonly accounts: ReadonlyMap<string, ReadonlyArray<Money>>;
  /** What each day changed, signed; the first day opens the period and changes nothing. */
  readonly changes: Record<ChangeKind, ReadonlyArray<Money>>;
  readonly moves: ReadonlyArray<Move>;
  readonly rates: RateNote;
}

export function wealthDays({
  accounts,
  transactions,
  period,
  ctx,
  interestTags,
}: {
  /** Every account, archived too. */
  accounts: ReadonlyArray<Account>;
  transactions: ReadonlyArray<Transaction>;
  period: Period;
  ctx: AnalyticsContext;
  interestTags: ReadonlySet<string>;
}): WealthDays {
  const { rates } = ctx;
  const none: Money = { units: 0, instrument: rates.base };
  const opening = shiftDate(period.from, -1);
  const dates = eachDay(opening, shiftDate(period.to, -1));
  const dayOf = new Map(dates.map((date, i) => [date, i]));

  const total = dates.map(() => 0);
  const notes: Array<RateNote> = [];
  const values = new Map<string, Array<Money>>();
  for (const [id, native] of balanceHistory(accounts, transactions, dates)) {
    if (native.every((held) => held.units === 0)) {
      continue;
    }
    const valued = native.map((held, i) => convertAt(held, dates[i] ?? opening, rates));
    notes.push(noteOf(valued.filter((v) => v.source.units !== 0)));
    values.set(
      id,
      valued.map((v) => v.money),
    );
    for (const [i, v] of valued.entries()) {
      total[i] = (total[i] ?? 0) + v.money.units;
    }
  }

  const changes: Record<ChangeKind, Array<number>> = {
    income: dates.map(() => 0),
    expenses: dates.map(() => 0),
    interest: dates.map(() => 0),
    archived: dates.map(() => 0),
    "exchange-rate": dates.map(() => 0),
  };
  const add = (kind: ChangeKind, day: number, units: number) => {
    changes[kind][day] = (changes[kind][day] ?? 0) + units;
  };
  const covered = new Set(accounts.map((a) => a.id));
  const covers = (id: string | null): id is string => id !== null && covered.has(id);
  const moves: Array<Move> = [];
  for (const t of transactions) {
    const day = dayOf.get(t.date);
    if (t.deleted || day === undefined || day === 0) {
      continue;
    }
    if (!covers(t.incomeAccount) && !covers(t.outcomeAccount)) {
      continue;
    }
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow === null) {
      const { incomeAccount: to, outcomeAccount: from } = t;
      const { income, outcome } = transactionLegs(t);
      if (from !== to && covers(from) && covers(to)) {
        moves.push({ day, from, to, value: convertLeg(outcome, income, t.date, rates).money });
      }
      continue;
    }
    const value = convertAt(flow.amount, t.date, rates).money;
    if (flow.side === "income") {
      const account = ctx.accountsById.get(t.incomeAccount ?? "");
      add(
        !flow.refund && isInterest(t, account, interestTags) ? "interest" : "income",
        day,
        value.units,
      );
    } else {
      add("expenses", day, -value.units);
    }
  }
  const closed = writeOffs({
    accounts,
    transactions,
    savingsIds: new Set(accounts.map((a) => a.id)),
    interestTags,
    period,
    rates,
  });
  for (const w of closed) {
    add("archived", dayOf.get(w.date) ?? 0, w.money.units);
  }
  for (let day = 1; day < dates.length; day++) {
    const moved = CHANGE_KINDS.reduce((sum, kind) => sum + (changes[kind][day] ?? 0), 0);
    changes["exchange-rate"][day] = (total[day] ?? 0) - (total[day - 1] ?? 0) - moved;
  }

  const inBase = (units: ReadonlyArray<number>) =>
    units.map((u): Money => (u === 0 ? none : { units: u, instrument: rates.base }));
  return {
    dates,
    total: inBase(total),
    accounts: values,
    changes: {
      income: inBase(changes.income),
      expenses: inBase(changes.expenses),
      interest: inBase(changes.interest),
      archived: inBase(changes.archived),
      "exchange-rate": inBase(changes["exchange-rate"]),
    },
    moves,
    rates: noteOf(notes),
  };
}

// ---- a stretch of days ----

export interface WealthStep {
  readonly kind: ChangeKind;
  readonly value: Money;
}

export interface WealthChange {
  readonly opening: Money;
  readonly closing: Money;
  /** What moved it, zero ones left out: opening + Σ value = closing, exactly. */
  readonly steps: ReadonlyArray<WealthStep>;
}

/** What changed between the evenings of day `from` and day `to`. */
export function changeBetween(days: WealthDays, from: number, to: number): WealthChange {
  const none: Money = { units: 0, instrument: days.total[0]?.instrument ?? 0 };
  return {
    opening: days.total[from] ?? none,
    closing: days.total[to] ?? none,
    steps: CHANGE_KINDS.flatMap((kind) => {
      const value = sumMoney(none.instrument, days.changes[kind].slice(from + 1, to + 1));
      return value.units === 0 ? [] : [{ kind, value }];
    }),
  };
}

/** What was left of the money earned, interest with it, and its share of that; null when neither side moved. */
export function keptOf({
  opening,
  steps,
}: WealthChange): { readonly value: Money; readonly share: number | null } | null {
  const of = (...kinds: ReadonlyArray<ChangeKind>) =>
    steps.filter((step) => kinds.includes(step.kind)).map((step) => step.value);
  const earned = of("income", "interest");
  const spent = of("expenses");
  if (earned.length + spent.length === 0) {
    return null;
  }
  const value = sumMoney(opening.instrument, [...earned, ...spent]);
  return { value, share: ratio(value, sumMoney(opening.instrument, earned)) };
}

// ---- the spans a period is drawn in ----

export type SpanUnit = "day" | "week" | PeriodUnit;

export interface Span {
  readonly key: string;
  /** The month it is in, a longer one's first. */
  readonly month: Month;
  /** Its first and last day; a period may open or close inside a week or a month. */
  readonly first: string;
  readonly last: string;
  /** The evening it opens on and the one it closes on, as places in `dates`. */
  readonly from: number;
  readonly to: number;
}

/** The step a period is drawn in, so there are enough of them to read and room for each. */
export const spanUnit = (days: number): SpanUnit =>
  days <= 21
    ? "day"
    : days <= 100
      ? "week"
      : days <= 31 * 19
        ? "month"
        : days <= 366 * 5
          ? "quarter"
          : "year";

/** The Monday of a day's week. */
const weekOf = (date: string) =>
  shiftDate(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

export function spansOf(
  dates: ReadonlyArray<string>,
  unit: SpanUnit,
  startDay: number,
): Array<Span> {
  const spans: Array<Span> = [];
  for (const [day, date] of dates.entries()) {
    if (day === 0) {
      continue;
    }
    const short = unit === "day" || unit === "week";
    const month = unitStart(monthOf(date, startDay), short ? "month" : unit);
    const key = unit === "day" ? date : unit === "week" ? weekOf(date) : month;
    const last = spans.at(-1);
    if (last?.key === key) {
      spans[spans.length - 1] = { ...last, last: date, to: day };
    } else {
      spans.push({ key, month, first: date, last: date, from: day - 1, to: day });
    }
  }
  return spans;
}

// ---- lanes: where the money is, and what moved between them ----

export interface Lane {
  readonly key: string;
  /** Value at the opening evening, then at each span's end: one more than there are spans. */
  readonly values: ReadonlyArray<Money>;
}

export interface LaneMove {
  /** The span it happened in. */
  readonly span: number;
  readonly from: string;
  readonly to: string;
  readonly value: Money;
}

export interface Lanes {
  readonly lanes: ReadonlyArray<Lane>;
  readonly moves: ReadonlyArray<LaneMove>;
}

/** The accounts gathered into lanes by `laneOf` (null leaves an account out), and the moves between lanes. */
export function lanesOf(
  days: WealthDays,
  spans: ReadonlyArray<Span>,
  laneOf: (account: string) => string | null,
): Lanes {
  const base = days.total[0]?.instrument ?? 0;
  const evenings = [0, ...spans.map((s) => s.to)];
  const parts = new Map<string, Array<ReadonlyArray<Money>>>();
  for (const [id, values] of days.accounts) {
    const key = laneOf(id);
    if (key !== null) {
      parts.set(key, [...(parts.get(key) ?? []), values]);
    }
  }
  const lanes = [...parts].map(([key, accounts]) => ({
    key,
    values: evenings.map((day) =>
      sumMoney(
        base,
        accounts.flatMap((values) => values[day] ?? []),
      ),
    ),
  }));

  const sums = new Map<string, LaneMove>();
  for (const move of days.moves) {
    const span = spans.findIndex((s) => move.day > s.from && move.day <= s.to);
    const [from, to] = [laneOf(move.from), laneOf(move.to)];
    if (span < 0 || from === null || to === null || from === to) {
      continue;
    }
    const key = `${span}|${from}|${to}`;
    const before = sums.get(key);
    sums.set(key, {
      span,
      from,
      to,
      value: before ? sumMoney(base, [before.value, move.value]) : move.value,
    });
  }
  return { lanes, moves: [...sums.values()] };
}

/** The moves that say something of the savings and the loans; those between everyday accounts do not. */
export const MOVE_KINDS = ["saved", "withdrawn", "borrowed", "repaid"] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];

/** The kinds of move the period had. */
export function moveKinds(
  days: WealthDays,
  groupOf: (account: string) => AccountGroup | null,
): Array<MoveKind> {
  const kindOf = (move: Move): MoveKind | null => {
    const [from, to] = [groupOf(move.from), groupOf(move.to)];
    if (from === null || to === null || from === to) {
      return null;
    }
    if (from === "loans") {
      return "borrowed";
    }
    if (from === "savings") {
      return "withdrawn";
    }
    return to === "savings" ? "saved" : to === "loans" ? "repaid" : null;
  };
  const had = new Set(days.moves.map(kindOf));
  return MOVE_KINDS.filter((kind) => had.has(kind));
}
