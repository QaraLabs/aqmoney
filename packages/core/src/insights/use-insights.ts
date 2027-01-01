import { useSelector } from "@tanstack/react-store";

import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "#/hooks/use-today.ts";
import {
  categoryShifts,
  mostFrequentPayee,
  regularPayments,
  standoutPurchase,
} from "#/insights/insights.ts";
import { monthBreakdown } from "#/lib/breakdown.ts";
import type { AnalyticsContext, BreakdownKind } from "#/lib/breakdown.ts";
import { includeCreditPayments, projection } from "#/lib/device-preferences.ts";
import { formatDayRange } from "#/lib/format-date.ts";
import { fromUnits, roundUnits, sumMoney } from "#/lib/money.ts";
import { monthOf, monthRange, shiftMonth } from "#/lib/month.ts";
import { netWorthOn } from "#/lib/net-worth.ts";
import { dayNumber, sampleDates, shiftDate } from "#/lib/rates.ts";
import type { RateTable } from "#/lib/rates.ts";
import { daysOfLiving, typicalExpenses } from "#/lib/runway.ts";
import { shared } from "#/lib/shared.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { sidesOf } from "#/shared/api/zenmoney/joined-accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// What Insights reads, in the iPhone app and on a phone's web page alike, so their figures agree. What goes through every
// transaction is `shared`: a screen, what opens over it and the next visit read one result.

interface Subject {
  ledger: Ledger;
  /** The main currency, with its rate. */
  base: Instrument;
}

/** How many months back a usual one is read from. */
const YEAR = 12;

/** The days a period is compared with, named: from `before` to the day before it starts. */
export const daysBefore = (before: string, from: string, locale: string): string =>
  formatDayRange(before, shiftDate(from, -1), locale);

/** The days a drawer is about, both included, and the first of as many days before them. */
export interface Period {
  readonly from: string;
  readonly to: string;
  readonly before?: string | undefined;
}

const regularOf = shared(regularPayments);

/** Everyone who is paid about once a month. */
export function useRegular({ ledger, base }: Subject) {
  const today = useToday();
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const { all, ctx } = useAnalyticsData(ledger, base, shiftMonth(now, -YEAR), now, today);
  return all && regularOf(all, ctx, today);
}

export const RANGES = { month: 30, quarter: 91, year: 365, all: null } as const;
export type Range = keyof typeof RANGES;

/** Into how many equal parts the bars of a finding cut a range: weeks, months, quarters. */
const PARTS = { month: 4, quarter: 3, year: 4, all: 1 } as const;

/** The first day of a range up to today, and of the ledger: before that there is nothing to draw. */
function useStart(ledger: Ledger, range: Range) {
  const today = useToday();
  const since = useFirstMonth();
  const first = since && monthRange(since, ledger.user.monthStartDay).from;
  const back = RANGES[range];
  const wanted = back === null ? first : shiftDate(today, -back);
  return { today, first, from: first && wanted && first > wanted ? first : (wanted ?? today) };
}

const worthOf = shared(
  (
    all: ReadonlyArray<Transaction>,
    ledger: Ledger,
    rates: RateTable,
    from: string,
    today: string,
    account?: Account,
  ) =>
    netWorthOn(
      account ? sidesOf(account, ledger.joined) : [...ledger.accountsById.values()],
      all,
      sampleDates(from, today),
      rates,
    ),
);

/** Net worth over the last days, or since the first transaction; and `own`, the same of one account alone. */
export function useWorth({ ledger, base }: Subject, range: Range, account: Account | undefined) {
  const { from, today } = useStart(ledger, range);
  const startDay = ledger.user.monthStartDay;
  const { all, ctx } = useAnalyticsData(
    ledger,
    base,
    monthOf(from, startDay),
    monthOf(today, startDay),
    today,
  );
  return {
    days: all && worthOf(all, ledger, ctx.rates, from, today),
    own: all && account && worthOf(all, ledger, ctx.rates, from, today, account),
  };
}

const insightsOf = shared(
  (
    all: ReadonlyArray<Transaction>,
    ctx: AnalyticsContext,
    range: Range,
    from: string,
    before: string | undefined,
    today: string,
    withRepayments: boolean,
  ) => {
    const startDay = ctx.monthStartDay;
    const end = shiftDate(today, 1);
    const of = (side: BreakdownKind) =>
      monthBreakdown(all, monthOf(today, startDay), side, "category", ctx, {
        range: { from, to: end },
        compare: before ? [{ from: before, to: from }] : [],
        includeCreditPayments: side === "expense" && withRepayments,
        // enough to find one among them that does not come every month
        largestLimit: 30,
      });
    const [income, expense] = [of("income"), of("expense")];
    const days = { from, to: today, before };
    const regular = regularOf(all, ctx, today);
    const count = 2 * PARTS[range];
    const length = before ? dayNumber(end) - dayNumber(before) : 0;
    const cut = (part: number) => shiftDate(before ?? from, Math.round((length * part) / count));
    /** Spending by category in the period before and this one, each cut into the same number of parts. */
    const parts = before
      ? Array.from({ length: count }, (_, part) => {
          const { groups } = monthBreakdown(
            all,
            monthOf(today, startDay),
            "expense",
            "category",
            ctx,
            {
              range: { from: cut(part), to: cut(part + 1) },
              includeCreditPayments: withRepayments,
            },
          );
          return new Map(groups.map((group) => [group.key, group.total]));
        })
      : [];
    return {
      income,
      expense,
      days,
      regular,
      shifts: before
        ? categoryShifts(expense).map((shift) => ({
            ...shift,
            parts: parts.map((part, index) => ({
              amount: Math.max(0, fromUnits(part.get(shift.key)?.units ?? 0)),
              now: index >= count / 2,
            })),
          }))
        : [],
      frequent: mostFrequentPayee(all, ctx, days),
      standout: standoutPurchase(expense, new Map(all.map((t) => [t.id, t])), ctx, regular),
    };
  },
);

const without = shared((all: ReadonlyArray<Transaction>, excluded: (t: Transaction) => boolean) =>
  all.filter((t) => !excluded(t)),
);

/**
 * Where the money of the last days went and came from, against as many days before them; and what of it is worth
 * noticing (`insights.ts`). `excluded` are purchases it leaves out (`useEventExclusion`).
 */
export function useInsights(
  { ledger, base }: Subject,
  range: Range,
  excluded?: (t: Transaction) => boolean,
) {
  const { from, first, today } = useStart(ledger, range);
  const startDay = ledger.user.monthStartDay;
  const back = RANGES[range];
  const earlier = back === null ? undefined : shiftDate(from, -back);
  // half a period before is no comparison
  const before = first && earlier && earlier >= first ? earlier : undefined;
  const { all, ctx } = useAnalyticsData(
    ledger,
    base,
    monthOf(before ?? from, startDay),
    monthOf(today, startDay),
    today,
  );
  const withRepayments = useSelector(includeCreditPayments.atom);
  const rows = all && excluded ? without(all, excluded) : all;
  return rows && insightsOf(rows, ctx, range, from, before, today, withRepayments);
}

/** What accounts and savings hold today, and what a usual month costs. */
const heldOf = shared(
  (all: ReadonlyArray<Transaction>, ledger: Ledger, ctx: AnalyticsContext, today: string) => {
    const [now] = netWorthOn([...ledger.accountsById.values()], all, [today], ctx.rates);
    const { base } = ctx.rates;
    return (
      now && {
        median: { units: roundUnits(typicalExpenses(all, ctx, today), 0), instrument: base },
        held: sumMoney(
          base,
          (["accounts", "savings"] as const).flatMap((group) => now.byGroup.get(group) ?? []),
        ),
      }
    );
  },
);

/**
 * How many days accounts and savings last with nothing coming in, at what the reader says a month costs or else at the
 * median one; undefined while too few months are known.
 */
export function useRunway({ ledger, base }: Subject) {
  const today = useToday();
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const since = useFirstMonth();
  const { all, ctx } = useAnalyticsData(ledger, base, shiftMonth(now, -YEAR), now, today);
  const chosen = useSelector(projection.atom, ({ living }) => living);
  const past = all && heldOf(all, ledger, ctx, today);
  // the first month is rarely whole, and fewer than three whole ones say nothing of a usual one
  if (!past || past.median.units <= 0 || since === undefined || shiftMonth(since, 4) > now) {
    return undefined;
  }
  // one typed in another main currency says nothing in this one
  const living = chosen?.instrument === base.id ? chosen : past.median;
  return { ...past, living, days: daysOfLiving(past.held, living) };
}
