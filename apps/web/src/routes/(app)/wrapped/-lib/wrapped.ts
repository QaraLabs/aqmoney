import { monthBreakdown, monthStrip } from "@aqmoney/core/lib/breakdown.ts";
import type {
  AnalyticsContext,
  BreakdownGroup,
  LargestTransaction,
} from "@aqmoney/core/lib/breakdown.ts";
import { comparison } from "@aqmoney/core/lib/compare.ts";
import { categoryOf, flowOf } from "@aqmoney/core/lib/ledger.ts";
import { change, ratio, shareOf, subtractMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import {
  dateOf,
  monthOf,
  monthSchema,
  monthsBetween,
  shiftMonth,
  unitRange,
} from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { netWorthByMonth } from "@aqmoney/core/lib/net-worth.ts";
import type { NetWorthMonth } from "@aqmoney/core/lib/net-worth.ts";
import { eachDay, shiftDate } from "@aqmoney/core/lib/rates.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

// Year Wrapped (DESIGN.md, Year Wrapped): one finding of the year per card, all read from the
// replica. A finding the data does not support has no card. The year is Breakdown's: it opens on
// the user's month start day, counts as `flowOf` does, and while it runs it is compared with the
// same days of the year before.

/** Fewer visits than this make no favourite. */
const FAVOURITE_VISITS = 3;
/** Fewer purchases than this say nothing about a weekday. */
const HABIT_PURCHASES = 20;
/** How many categories are drawn beside the biggest. */
const CATEGORIES_DRAWN = 9;
/** Fewer whole months than this have no busiest and quietest one. */
const RANKED_MONTHS = 3;

export interface BloomMonth {
  readonly month: Month;
  readonly income: Money;
  readonly expense: Money;
}

const keptIn = (month: BloomMonth) => month.income.units - month.expense.units;

export type WrappedCard =
  | {
      readonly kind: "total";
      readonly income: Money;
      readonly expense: Money;
      readonly kept: Money;
      /** Against the year before; null when it had nothing. */
      readonly incomeChange: number | null;
      readonly expenseChange: number | null;
    }
  | {
      readonly kind: "bloom";
      /** The year's twelve, those yet to come empty. */
      readonly all: ReadonlyArray<BloomMonth>;
      /** Whole months, and those of them that earned more than they spent. */
      readonly whole: number;
      readonly kept: number;
      /** The month most was kept in. */
      readonly best: BloomMonth;
    }
  | {
      readonly kind: "category";
      readonly tag: Tag;
      readonly total: Money;
      readonly share: number;
      /** Its share of the year before's expenses; null when that year had none. */
      readonly previousShare: number | null;
      /** The largest categories, this one first. */
      readonly largest: ReadonlyArray<{ readonly tag: Tag; readonly total: Money }>;
    }
  | {
      readonly kind: "payee";
      readonly payee: string;
      readonly total: Money;
      /** Purchases there, refunds left out. */
      readonly visits: number;
      readonly average: Money;
    }
  | {
      readonly kind: "purchase";
      readonly purchase: LargestTransaction;
      readonly payee: string | null;
      readonly tag: Tag | null;
      /** How many ordinary (median) purchases it is worth. */
      readonly times: number;
    }
  | {
      readonly kind: "months";
      readonly busiest: { readonly month: Month; readonly total: Money };
      readonly quietest: { readonly month: Month; readonly total: Money };
      /** The year's twelve, those yet to come empty. */
      readonly all: ReadonlyArray<{ readonly month: Month; readonly total: Money }>;
    }
  | {
      readonly kind: "habits";
      /** A date on the weekday with the most purchases. */
      readonly weekday: string;
      readonly purchases: number;
      /** The longest run of days without a purchase; null when every day had one. */
      readonly quiet: { readonly from: string; readonly to: string; readonly days: number } | null;
      /** Every day of the year so far with how many purchases it had, in order. */
      readonly days: ReadonlyArray<{ readonly date: string; readonly purchases: number }>;
    }
  | {
      readonly kind: "worth";
      readonly opening: NetWorthMonth;
      readonly closing: NetWorthMonth;
      readonly change: Money;
      /** Null when nothing was in savings at either end. */
      readonly savings: Money | null;
      /** Net worth at the opening and at each month's end since. */
      readonly path: ReadonlyArray<Money>;
    };

export type CardOf<K extends WrappedCard["kind"]> = Extract<WrappedCard, { kind: K }>;

export interface YearWrapped {
  readonly year: number;
  /** The year is still running, so it is compared with the same days of the one before. */
  readonly partial: boolean;
  /** In the order they play; none when nothing was earned or spent. */
  readonly cards: ReadonlyArray<WrappedCard>;
}

/** A date's weekday counted from Monday, 0 to 6. */
export const mondayFirst = (date: string) => (dateOf(date).getDay() + 6) % 7;

export const yearStart = (year: number): Month => monthSchema.parse(`${year}-01`);
export const yearOf = (month: Month): number => Number(month.slice(0, 4));

export function yearWrapped({
  transactions,
  accounts,
  year,
  today,
  first,
  ctx,
}: {
  transactions: ReadonlyArray<Transaction>;
  /** Every account, archived too. */
  accounts: ReadonlyArray<Account>;
  year: number;
  today: string;
  /** The ledger's first month. */
  first: Month | undefined;
  ctx: AnalyticsContext;
}): YearWrapped {
  const start = yearStart(year);
  const startDay = ctx.monthStartDay;
  const range = unitRange(start, "year", startDay);
  const partial = today >= range.from && today < range.to;
  const last = partial ? today : shiftDate(range.to, -1);
  // only with a year recorded from its start: against half a year everything would have doubled
  const compare =
    first !== undefined && first <= yearStart(year - 1)
      ? comparison(start, "year", { today, startDay, first, unit: "year" }).ranges
      : [];
  const options = { unit: "year", compare } as const;
  const income = monthBreakdown(transactions, start, "income", "category", ctx, options);
  const expense = monthBreakdown(transactions, start, "expense", "category", ctx, {
    ...options,
    // every purchase, for what an ordinary one is
    largestLimit: Number.POSITIVE_INFINITY,
  });
  if (income.groups.length === 0 && expense.groups.length === 0) {
    return { year, partial, cards: [] };
  }

  const byId = new Map(transactions.map((t) => [t.id, t]));
  const isPurchase = (t: Transaction) => {
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    return flow?.side === "expense" && !flow.refund;
  };

  const cards: Array<WrappedCard | null> = [
    {
      kind: "total",
      income: income.total,
      expense: expense.total,
      kept: subtractMoney(income.total, expense.total),
      incomeChange: change(income.total, income.previous),
      expenseChange: change(expense.total, expense.previous),
    },
    bloomCard(),
    categoryCard(expense.groups, expense.previous),
    payeeCard(),
    purchaseCard(),
    monthsCard(),
    habitsCard(),
    worthCard(),
  ];
  return { year, partial, cards: cards.filter((card) => card !== null) };

  function categoryCard(groups: ReadonlyArray<BreakdownGroup>, before: Money): WrappedCard | null {
    // a year of refunds can leave a group, or the whole side, below zero
    const top = groups.find((g) => g.tag !== null && g.total.units > 0);
    if (!top?.tag || top.share === null || expense.total.units <= 0) {
      return null;
    }
    return {
      kind: "category",
      tag: top.tag,
      total: top.total,
      share: top.share,
      previousShare: before.units > 0 ? ratio(top.previous, before) : null,
      largest: groups
        .flatMap(({ tag, total }) => (tag !== null && total.units > 0 ? [{ tag, total }] : []))
        .slice(0, CATEGORIES_DRAWN),
    };
  }

  // the place gone to most, not the one paid most: rent would win every year
  function payeeCard(): WrappedCard | null {
    let best: CardOf<"payee"> | null = null;
    const groups = monthBreakdown(transactions, start, "expense", "payee", ctx, options).groups;
    for (const { payee, total, transactionIds } of groups) {
      if (payee === null || total.units <= 0) {
        continue;
      }
      const visits = transactionIds.filter((id) => {
        const t = byId.get(id);
        return t !== undefined && isPurchase(t);
      }).length;
      // the groups come largest first, so of two with as many visits the one paid more stays
      if (visits < FAVOURITE_VISITS || (best && visits <= best.visits)) {
        continue;
      }
      const average = { units: shareOf(total.units, 1, visits), instrument: total.instrument };
      best = { kind: "payee", payee, total, visits, average };
    }
    return best;
  }

  function purchaseCard(): WrappedCard | null {
    const purchase = expense.largest[0];
    const t = purchase && byId.get(purchase.id);
    const median = expense.largest[Math.floor(expense.largest.length / 2)];
    if (!t || !median) {
      return null;
    }
    return {
      kind: "purchase",
      purchase,
      times: Math.round(ratio(purchase.value, median.value) ?? 1),
      payee: (t.merchant && ctx.merchantsById.get(t.merchant)?.title) || t.payee,
      tag: categoryOf(t, ctx.tagsById) ?? null,
    };
  }

  function bloomCard(): WrappedCard | null {
    const [earned, spent] = (["income", "expense"] as const).map((side) =>
      monthStrip(transactions, shiftMonth(start, 11), side, ctx),
    );
    const all = (earned ?? []).flatMap(({ month, total }, i) => {
      const cost = spent?.[i]?.total;
      return cost ? [{ month, income: total, expense: cost }] : [];
    });
    // whole months only, as for the busiest one
    const lastMonth = monthOf(last, startDay);
    const months = all.filter(
      ({ month, income: of }) =>
        of.units > 0 && (!partial || month < lastMonth) && first !== undefined && month > first,
    );
    const kept = months.filter((month) => keptIn(month) > 0);
    const best = [...kept].sort((a, b) => keptIn(b) - keptIn(a))[0];
    return months.length < RANKED_MONTHS || !best
      ? null
      : { kind: "bloom", all, whole: months.length, kept: kept.length, best };
  }

  function monthsCard(): WrappedCard | null {
    // whole months only: the running one, or the one the ledger starts in, would always be quiet
    const lastMonth = monthOf(last, startDay);
    const all = monthStrip(transactions, shiftMonth(start, 11), "expense", ctx);
    const months = all.filter(
      ({ month, total }) =>
        total.units > 0 && (!partial || month < lastMonth) && first !== undefined && month > first,
    );
    if (months.length < RANKED_MONTHS) {
      return null;
    }
    const ranked = [...months].sort((a, b) => b.total.units - a.total.units);
    const [busiest, quietest] = [ranked[0], ranked.at(-1)];
    if (!busiest || !quietest || busiest.total.units <= quietest.total.units) {
      return null;
    }
    return { kind: "months", busiest, quietest, all };
  }

  function habitsCard(): WrappedCard | null {
    const days = transactions
      .filter((t) => t.date >= range.from && t.date <= last && isPurchase(t))
      .map((t) => t.date);
    if (days.length < HABIT_PURCHASES) {
      return null;
    }
    const weekdays = new Map<number, { weekday: string; purchases: number }>();
    for (const date of days) {
      const day = dateOf(date).getDay();
      const purchases = (weekdays.get(day)?.purchases ?? 0) + 1;
      weekdays.set(day, { weekday: date, purchases });
    }
    const [top] = [...weekdays.values()].sort((a, b) => b.purchases - a.purchases);
    if (!top) {
      return null;
    }

    const perDay = new Map<string, number>();
    for (const date of days) {
      perDay.set(date, (perDay.get(date) ?? 0) + 1);
    }
    // from the first purchase, so the days before the ledger began are no achievement
    const firstDay = [...perDay.keys()].sort()[0] ?? last;
    let quiet: CardOf<"habits">["quiet"] = null;
    let from: string | null = null;
    let run = 0;
    for (const date of eachDay(firstDay, last)) {
      if (perDay.has(date)) {
        from = null;
        run = 0;
        continue;
      }
      from ??= date;
      run += 1;
      if (run > (quiet?.days ?? 0)) {
        quiet = { from, to: date, days: run };
      }
    }
    return {
      kind: "habits",
      ...top,
      quiet,
      days: eachDay(range.from, last).map((date) => ({ date, purchases: perDay.get(date) ?? 0 })),
    };
  }

  function worthCard(): WrappedCard | null {
    const on = (date: string) =>
      netWorthByMonth(
        accounts,
        transactions,
        [monthOf(date, startDay)],
        ctx.rates,
        date,
        startDay,
      )[0];
    const opening = on(shiftDate(range.from, -1));
    const closing = on(last);
    if (!opening || !closing) {
      return null;
    }
    const [before, after] = [opening.byGroup.get("savings"), closing.byGroup.get("savings")];
    const moved = subtractMoney(closing.total, opening.total);
    if (moved.units === 0) {
      return null;
    }
    const months = monthsBetween(start, monthOf(last, startDay));
    const ends = netWorthByMonth(accounts, transactions, months, ctx.rates, last, startDay);
    return {
      kind: "worth",
      opening,
      closing,
      change: moved,
      savings:
        before && after && (before.units !== 0 || after.units !== 0)
          ? subtractMoney(after, before)
          : null,
      path: [opening, ...ends].map((worth) => worth.total),
    };
  }
}
