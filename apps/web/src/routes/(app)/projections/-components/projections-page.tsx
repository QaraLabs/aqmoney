import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";
import { IoTelescope } from "react-icons/io5";

import { LedgerError } from "#/components/ledger-error.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { PageBack } from "#/components/page-back.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderControls,
  PageHeaderTitle,
} from "#/components/page.tsx";
import { BlocksMenu, PageBlocks } from "#/components/page-blocks.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { BarsSkeleton, RowsSkeleton } from "#/components/skeletons.tsx";
import { StatRow, StatRowLabel, StatRows, StatRowValue } from "#/components/stat.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { NewTransactionButton } from "#/features/transaction-editor/index.ts";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { hiddenGroups, projection } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDate, formatMonthInText } from "@aqmoney/core/lib/format-date.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { firstDatedDay } from "@aqmoney/core/lib/ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import {
  averageMoney,
  roundUnits,
  subtractMoney,
  sumMoney,
  toUnits,
} from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthOf, shiftMonth } from "@aqmoney/core/lib/month.ts";
import { convertAt } from "@aqmoney/core/lib/rates.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { useBudgets } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import { useReminderMarkers } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { interestTagIds } from "../../net-worth/-lib/savings.ts";
import { CUSHION_MONTHS, earlyPayoff, plannedMoney } from "../-lib/plan.ts";
import {
  about,
  fromAverage,
  LEAST_MONTHS,
  loanEnds,
  pastMoney,
  project,
  reaches,
  spreadOf,
} from "../-lib/projection.ts";
import { lengthText, typicalExpenses } from "@aqmoney/core/lib/runway.ts";
import { savingsRates } from "../-lib/savings-rate.ts";
import { DEFAULT_SPAN, SPANS } from "../-lib/view.ts";
import type { Span } from "../-lib/view.ts";
import { HorizonChart } from "./horizon-chart.tsx";
import { Plans } from "./plans.tsx";
import { RunwayCard } from "./runway-card.tsx";

// Projections (DESIGN.md, Projections): where the money on accounts and in savings goes by the reader's budgets
// and planned operations, or if things stay as they were in the past year, and what changes it. Everything is computed here, from the reader's own data.

const route = getRouteApi("/(app)/projections/");

export function ProjectionsPage() {
  const state = useLedger();
  const base =
    state.status === "ready" ? state.ledger.instruments.get(state.ledger.currency) : undefined;
  return (
    <Page>
      <PageHeader>
        <PageBack render={<Link to="/analytics" />} />
        <PageHeaderTitle>{m.nav_projections()}</PageHeaderTitle>
        <PageHeaderControls>
          <Badge variant="secondary">{m.projection_experimental()}</Badge>
        </PageHeaderControls>
        <PageHeaderActions>
          <NewTransactionButton />
        </PageHeaderActions>
      </PageHeader>
      {state.status === "error" ? (
        <LedgerError code={state.error.code} />
      ) : state.status === "ready" && base ? (
        <Projections ledger={state.ledger} base={base} />
      ) : (
        <ProjectionsSkeleton />
      )}
    </Page>
  );
}

/** The plan is worked out this far whatever the page shows, since a loan can end after it. */
const LONGEST = Math.max(...SPANS) * 12;
/** The expected line alone. */
const NO_SPREAD = spreadOf([], 0);

function Projections({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const { years = DEFAULT_SPAN, plan: open } = route.useSearch();
  const navigate = route.useNavigate();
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

  const past = useMemo(() => {
    const first = all && firstDatedDay(all);
    if (!all || first === undefined) {
      return undefined;
    }
    const accounts = [...ledger.accountsById.values()];
    const typical = typicalExpenses(all, ctx, today);
    return {
      loans: loanEnds(accounts, all, now),
      living: { units: roundUnits(typical, 0), instrument: base.id },
      converted: accounts.some(
        (a) =>
          !a.archive &&
          a.instrument !== base.id &&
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
  }, [all, ledger, ctx, today, now, base.id]);
  const money = past?.money;
  const plan = useMemo(
    () =>
      past && all && markers && budgets
        ? plannedMoney({
            accounts: [...ledger.accountsById.values()],
            transactions: all,
            markers,
            budgets,
            tags: ledger.tags,
            ctx,
            rates: ledger.instruments,
            interestTags: interestTagIds(ledger.tags),
            loans: past.loans,
            today,
            months: LONGEST,
          })
        : undefined,
    [past, all, markers, budgets, ledger, ctx, today],
  );
  const rates = useMemo(
    () =>
      all && markers
        ? savingsRates({
            accounts: [...ledger.accountsById.values()],
            transactions: all,
            markers,
            ctx,
            interestTags: interestTagIds(ledger.tags),
            today,
            months: LONGEST,
          })
        : [],
    [all, markers, ledger, ctx, today],
  );
  // drawn from the past alone, so nothing the reader tries computes it again
  const spread = useMemo(() => {
    // a plan needs no past, but too short a one says nothing of how far off it can be
    const enough = money && money.left.length >= LEAST_MONTHS;
    return enough ? spreadOf(fromAverage(plan ? money.swings : money.left), months) : NO_SPREAD;
  }, [money, plan, months]);

  if (!past || plan === undefined) {
    return <ProjectionsSkeleton />;
  }
  if (!money || (!plan && money.left.length < LEAST_MONTHS)) {
    return <ShortHistory />;
  }
  const currency = ledger.currencyOf(base.id);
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
  const expected = about(last.expected);
  const change = about(subtractMoney(last.expected, first.expected));
  const kept = sumMoney(base.id, usual.slice(0, months));
  const beside = sumMoney(
    base.id,
    usual.slice(0, months).map(() => unplanned),
  );
  // what the headline is made of, in the order it adds up
  const parts = [
    { label: m.projection_now(), value: first.expected },
    {
      label: plan ? m.projection_left_plan() : m.projection_left_past(),
      value: kept,
      signed: true,
    },
    { label: m.projection_unplanned(), value: beside, signed: true },
    {
      // as a bank states it: a year of months, before the interest earns too
      label: m.projection_interest({
        rate: formatPercent(
          (rates.slice(0, months).reduce((sum, rate) => sum + rate, 0) / months) * 12,
          locale,
          1,
        ),
      }),
      value: last.earned,
      signed: true,
    },
    {
      label: m.projection_plans(),
      value: subtractMoney(
        last.expected,
        sumMoney(base.id, [first.expected, kept, beside, last.earned]),
      ),
      signed: true,
    },
    // a rounding of a few units is not an event
  ].filter(({ value, signed }) => !signed || Math.abs(value.units) >= toUnits(1));
  const out = first.expected.units > 0 ? reaches(ahead, 0) : null;

  return (
    <BlocksMenu page="projections">
      <PageBlocks
        page="projections"
        blocks={{
          projection: (
            <Card>
              <CardHeader className="flex flex-wrap justify-between">
                <CardTitle>{m.projection_title()}</CardTitle>
                <SegmentedControl
                  aria-label={m.projection_span()}
                  values={SPANS.map(String)}
                  value={String(years)}
                  onValueChange={(next) => {
                    const span = SPANS.find((s) => String(s) === next);
                    void navigate({
                      search: (prev) => ({
                        ...prev,
                        years: span === DEFAULT_SPAN ? undefined : span,
                      }),
                      replace: true,
                    });
                  }}
                  className="max-sm:w-full"
                >
                  {SPANS.map((span: Span) => (
                    <ToggleGroupItem key={span} value={String(span)}>
                      {lengthText(span * 12)}
                    </ToggleGroupItem>
                  ))}
                </SegmentedControl>
              </CardHeader>
              <CardContent className="flex flex-col gap-6">
                <div className="flex flex-col gap-1">
                  <p className="text-muted-foreground">
                    {m.projection_expected_on({ date: formatDate(last.date, locale) })}
                  </p>
                  <div className="flex min-h-7 flex-wrap items-center gap-3">
                    <Amount
                      value={expected}
                      currency={currency}
                      tone={last.expected.units < 0 && !hidden ? "negative" : "plain"}
                      size="headline"
                      hidden={hidden}
                    />
                    <DeltaPill tone={hidden ? "neutral" : change.units < 0 ? "negative" : "income"}>
                      <Amount
                        value={change}
                        currency={currency}
                        tone={hidden ? "plain" : change.units < 0 ? "negative" : "income"}
                        size="label"
                        signed
                        hidden={hidden}
                      />
                    </DeltaPill>
                  </div>
                  {out !== null && (
                    <p className="text-negative">
                      {m.projection_out({
                        month: formatMonthInText(
                          monthOf(ahead[Math.ceil(out)]?.date ?? last.date),
                          locale,
                        ),
                      })}
                    </p>
                  )}
                </div>
                <HorizonChart
                  past={money}
                  months={ahead}
                  livingAt={livingAt}
                  currency={currency}
                  hidden={hidden}
                />
                <StatRows>
                  {parts.map(({ label, value, signed }) => (
                    <StatRow key={label}>
                      <StatRowLabel>{label}</StatRowLabel>
                      <StatRowValue>
                        <Amount
                          value={signed ? about(value) : value}
                          currency={currency}
                          tone={
                            hidden || !signed ? "plain" : value.units < 0 ? "negative" : "income"
                          }
                          signed={signed}
                          hidden={hidden}
                        />
                      </StatRowValue>
                    </StatRow>
                  ))}
                </StatRows>
                {plan && (
                  <p className="type-label font-normal text-muted-foreground">
                    {m.projection_by_plan({ month: formatMonthInText(plan.until, locale) })}
                  </p>
                )}
                {last.earned.units > 0 && (
                  <p className="type-label font-normal text-muted-foreground">
                    {m.projection_rates_about()}
                  </p>
                )}
                {past.converted && (
                  <p className="type-label font-normal text-muted-foreground">
                    {m.projection_about()}
                  </p>
                )}
              </CardContent>
            </Card>
          ),
          loans: plan && (plan.owed[0]?.units ?? 0) > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>{m.projection_loans()}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-6">
                <StatRows>
                  {[
                    ...plan.repaid.map(({ account, date }) => ({
                      label: m.projection_loan_scheduled({ name: account.title }),
                      date,
                    })),
                    ...[
                      { label: m.projection_loans_early(), at: payoff?.all },
                      {
                        label: m.projection_loans_cushion({
                          months: lengthText(CUSHION_MONTHS),
                        }),
                        at: payoff?.cushioned,
                      },
                    ].flatMap(({ label, at }) => {
                      const date = longest[at ?? -1]?.date;
                      return date ? [{ label, date }] : [];
                    }),
                  ].map(({ label, date }) => (
                    <StatRow key={label}>
                      <StatRowLabel>{label}</StatRowLabel>
                      <StatRowValue>
                        {date === today
                          ? m.projection_loans_now()
                          : formatMonthInText(monthOf(date), locale)}
                      </StatRowValue>
                    </StatRow>
                  ))}
                </StatRows>
                <p className="type-label font-normal text-muted-foreground">
                  {m.projection_loans_about()}
                </p>
              </CardContent>
            </Card>
          ),
          plans: (
            <Plans
              plans={events}
              open={open}
              onOpen={(id) => void navigate({ search: (prev) => ({ ...prev, plan: id }) })}
              loans={plan ? [] : past.loans}
              ledger={ledger}
              now={now}
              months={months}
              hidden={hidden}
            />
          ),
          runway: livingAt(0).units > 0 && (
            <RunwayCard
              today={today}
              money={first.expected}
              later={last}
              living={livingAt(0)}
              livingLater={livingAt(months)}
              currency={currency}
              hidden={hidden}
            />
          ),
        }}
      />
    </BlocksMenu>
  );
}

function ShortHistory() {
  return (
    <Empty className="py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IoTelescope />
        </EmptyMedia>
        <EmptyTitle>{m.projection_short()}</EmptyTitle>
        <EmptyDescription>{m.projection_short_about()}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function ProjectionsSkeleton() {
  return (
    <div className="flex flex-col gap-10 max-sm:gap-8" aria-busy aria-label={m.status_loading()}>
      <Card>
        <CardContent className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-10 w-64" />
          </div>
          <BarsSkeleton className="h-95" />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <RowsSkeleton count={3} />
        </CardContent>
      </Card>
    </div>
  );
}
