import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "#/hooks/use-today.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { hiddenGroups, projection } from "#/lib/device-preferences.ts";
import { formatMonth, formatMonthInText } from "#/lib/format-date.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { interestTagIds } from "#/lib/interest.ts";
import { firstDatedDay } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { averageMoney, roundUnits, subtractMoney, sumMoney, toUnits } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import { monthOf, shiftMonth } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import { convertAt } from "#/lib/rates.ts";
import { lengthText, typicalExpenses } from "#/lib/runway.ts";
import { shared } from "#/lib/shared.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { useBudgets } from "#/shared/api/zenmoney/budgets.ts";
import type { Budget } from "#/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { CUSHION_MONTHS, earlyPayoff, plannedMoney } from "./plan.ts";
import {
  about,
  fromAverage,
  LEAST_MONTHS,
  loanEnds,
  monthsApart,
  pastMoney,
  project,
  reaches,
  spreadOf,
} from "./projection.ts";
import type { LoanEnd, Plan } from "./projection.ts";
import { savingsRates } from "./savings-rate.ts";

// Projections (DESIGN.md, Projections), in the browser and in the iPhone app: where the money on accounts and in savings
// goes by the reader's budgets and planned operations, or if things stay as they were in the past year, and what
// changes it. Everything is computed here, from the reader's own data.

/** How many years ahead a projection can look. */
export const SPANS = [1, 3, 5, 10] as const;
export type Span = (typeof SPANS)[number];
export const DEFAULT_SPAN: Span = 3;

/** The plan is worked out this far whatever is shown, since a loan can end after it. */
const LONGEST = Math.max(...SPANS) * 12;
/** The expected line alone. */
const NO_SPREAD = spreadOf([], 0);

/** What the past says, whatever span is shown. */
const pastOf = shared(
  (
    all: ReadonlyArray<Transaction>,
    ledger: Ledger,
    ctx: AnalyticsContext,
    today: string,
    now: Month,
  ) => {
    const first = firstDatedDay(all);
    const accounts = [...ledger.accountsById.values()];
    const { base } = ctx.rates;
    return {
      loans: loanEnds(accounts, all, now),
      living: { units: roundUnits(typicalExpenses(all, ctx, today), 0), instrument: base },
      converted: accounts.some(
        (a) =>
          !a.archive &&
          a.instrument !== base &&
          (accountGroup(a) === "accounts" || accountGroup(a) === "savings"),
      ),
      money:
        first === null
          ? null
          : pastMoney({
              accounts,
              transactions: all,
              ctx,
              interestTags: interestTagIds(ledger.tags),
              today,
              first,
            }),
    };
  },
);

const planOf = shared(
  (
    all: ReadonlyArray<Transaction>,
    ledger: Ledger,
    ctx: AnalyticsContext,
    today: string,
    markers: ReadonlyArray<ReminderMarker>,
    budgets: ReadonlyArray<Budget>,
    loans: ReadonlyArray<LoanEnd>,
  ) =>
    plannedMoney({
      accounts: [...ledger.accountsById.values()],
      transactions: all,
      markers,
      budgets,
      tags: ledger.tags,
      ctx,
      rates: ledger.instruments,
      interestTags: interestTagIds(ledger.tags),
      loans,
      today,
      months: LONGEST,
    }),
);

const ratesOf = shared(
  (
    all: ReadonlyArray<Transaction>,
    ledger: Ledger,
    ctx: AnalyticsContext,
    today: string,
    markers: ReadonlyArray<ReminderMarker>,
  ) =>
    savingsRates({
      accounts: [...ledger.accountsById.values()],
      transactions: all,
      markers,
      ctx,
      interestTags: interestTagIds(ledger.tags),
      today,
      months: LONGEST,
    }),
);

/** Undefined while it is worked out, and null where the past is too short to say anything of the years ahead. */
export function useProjection({ ledger, base }: { ledger: Ledger; base: Instrument }, years: Span) {
  const locale = useSelector(localeAtom);
  const tried = useSelector(projection.atom);
  const hidden = useSelector(
    hiddenGroups.atom,
    (groups) => groups.includes("accounts") || groups.includes("savings"),
  );
  const today = useToday();
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const { all, ctx } = useAnalyticsData(ledger, base, shiftMonth(now, -12), now, today);
  const months = years * 12;
  const markers = useReminderMarkers().data;
  const budgets = useBudgets(now, shiftMonth(now, LONGEST + 1)).data;
  const past = all && pastOf(all, ledger, ctx, today, now);
  const money = past?.money;
  const plan =
    past && markers && budgets
      ? planOf(all, ledger, ctx, today, markers, budgets, past.loans)
      : undefined;
  const rates = all && markers ? ratesOf(all, ledger, ctx, today, markers) : [];
  // drawn from the past alone, so nothing the reader tries computes it again
  const spread = useMemo(() => {
    // a plan needs no past, but too short a one says nothing of how far off it can be
    const enough = money && money.left.length >= LEAST_MONTHS;
    return enough ? spreadOf(fromAverage(plan ? money.swings : money.left), months) : NO_SPREAD;
  }, [money, plan, months]);

  if (!past || plan === undefined) {
    return undefined;
  }
  if (!money || (!plan && money.left.length < LEAST_MONTHS)) {
    return null;
  }
  const inBase = (value: Money) => convertAt(value, today, ctx.rates).money;
  // the plan has the end of each loan already, so one added here before would count twice
  const events = plan
    ? tried.plans.filter((p) => !past.loans.some((loan) => loan.account.id === p.id))
    : tried.plans;
  const plans = events.filter((p) => p.on).map((p) => ({ ...p, amount: inBase(p.amount) }));
  const zero: Money = { units: 0, instrument: base.id };
  const usual =
    plan?.left ?? Array.from({ length: LONGEST }, () => averageMoney(base.id, money.left) ?? zero);
  // A plan leaves out what nobody plans: the big purchases and windfalls that moved the past year off its usual
  // month. They will come again, so the plan is taken with as much of them as there was.
  const unplanned =
    (plan && money.swings.length >= LEAST_MONTHS && averageMoney(base.id, money.swings)) || zero;
  const longest = project(
    money,
    {
      left: usual.map((month) => sumMoney(base.id, [month, unplanned])),
      rates,
      saves: plan?.saves ?? false,
      plans,
    },
    spread,
    { today, now },
  );
  const ahead = longest.slice(0, months + 1);
  const payoff = plan && earlyPayoff(plan, longest);
  /** What a month costs around this one from today: a year of the plan, or the past year's usual. */
  const livingAt = (month: number): Money => {
    const from = Math.max(Math.min(Math.floor(month), months - 12), 0);
    const cost = plan && averageMoney(base.id, plan.cost.slice(from, from + 12));
    return cost ? { ...cost, units: roundUnits(cost.units, 0) } : past.living;
  };
  const [first, last] = [ahead[0], ahead.at(-1)];
  if (!first || !last) {
    return null;
  }
  const kept = sumMoney(base.id, usual.slice(0, months));
  const beside = sumMoney(
    base.id,
    usual.slice(0, months).map(() => unplanned),
  );
  const out = first.expected.units > 0 ? reaches(ahead, 0) : null;
  return {
    today,
    now,
    /** A figure of a group the reader hides would give it away. */
    hidden,
    past: money,
    ahead,
    first,
    last,
    livingAt,
    expected: about(last.expected),
    change: about(subtractMoney(last.expected, first.expected)),
    /** The month nothing is left in. */
    out: out === null ? null : monthOf(ahead[Math.ceil(out)]?.date ?? last.date),
    /** What the expected amount is made of, in the order it adds up. */
    parts: [
      { label: m.projection_now(), value: first.expected },
      {
        label: plan ? m.projection_left_plan() : m.projection_left_past(),
        value: about(kept),
        signed: true,
      },
      { label: m.projection_unplanned(), value: about(beside), signed: true },
      {
        // as a bank states it: a year of months, before the interest earns too
        label: m.projection_interest({
          rate: formatPercent(
            (rates.slice(0, months).reduce((sum, rate) => sum + rate, 0) / months) * 12,
            locale,
            1,
          ),
        }),
        value: about(last.earned),
        signed: true,
      },
      {
        label: m.projection_plans(),
        value: about(
          subtractMoney(
            last.expected,
            sumMoney(base.id, [first.expected, kept, beside, last.earned]),
          ),
        ),
        signed: true,
      },
      // a rounding of a few units is not an event
    ].filter(({ value, signed }) => !signed || Math.abs(value.units) >= toUnits(1)),
    /** What the figures rest on, a sentence each. */
    notes: [
      plan && m.projection_by_plan({ month: formatMonthInText(plan.until, locale) }),
      last.earned.units > 0 && m.projection_rates_about(),
      past.converted && m.projection_about(),
    ].filter((note) => typeof note === "string"),
    /** When each loan is repaid, and when the money could repay all of them; null without a plan or a loan. */
    loans:
      plan && payoff && (plan.owed[0]?.units ?? 0) > 0
        ? [
            ...plan.repaid.map(({ account, date }) => ({
              label: m.projection_loan_scheduled({ name: account.title }),
              date,
            })),
            ...[
              { label: m.projection_loans_early(), at: payoff.all },
              {
                label: m.projection_loans_cushion({ months: lengthText(CUSHION_MONTHS) }),
                at: payoff.cushioned,
              },
            ].flatMap(({ label, at }) => {
              const date = longest[at ?? -1]?.date;
              return date ? [{ label, date }] : [];
            }),
          ].map(({ label, date }) => ({
            label,
            when:
              date === today ? m.projection_loans_now() : formatMonthInText(monthOf(date), locale),
          }))
        : null,
    events,
    /** Loans that end inside the projection, ready to be put in as events. */
    offered: (plan ? [] : past.loans).filter(
      (loan) =>
        monthsApart(now, loan.month) < months && !events.some((p) => p.id === loan.account.id),
    ),
  };
}

export type Projection = NonNullable<ReturnType<typeof useProjection>>;

// ---- what the reader tries ----

/** Kept on this device only. */
export const savePlans = (plans: ReadonlyArray<Plan>) =>
  projection.set({ ...projection.atom.get(), plans: [...plans] });

/** The end of a loan as an event: its payment stays from then on. */
export const loanRepaid = ({ account, payment, month }: LoanEnd): Plan => ({
  id: account.id,
  name: m.projection_loan_repaid({ name: account.title }),
  amount: payment,
  month,
  repeat: "month",
  on: true,
});

/** When an event is: its month, or from which month on. */
export function planWhen(plan: Plan, now: Month, locale: string): string {
  if (plan.repeat === "month") {
    return m.projection_plan_monthly({ month: formatMonthInText(plan.month, locale) });
  }
  const month = formatMonth(plan.month, locale);
  return plan.month < now ? m.projection_plan_past({ month }) : month;
}
