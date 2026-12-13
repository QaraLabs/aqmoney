import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { MagnifyingGlassIcon, PlusIcon, TrayIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { useCallback, useMemo } from "react";

import { BreakdownBlock } from "#/components/breakdown/breakdown-block.tsx";
import { lineOf } from "#/components/breakdown/items.ts";
import { ChartLegend } from "#/components/charts/chart-legend.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import { CompareOptions, comparedLabel, comparedName } from "#/components/compare-picker.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { SpendMeter, spendLevel } from "#/components/spend-meter.tsx";
import {
  StatCard,
  StatCards,
  StatDetail,
  StatFact,
  StatFactLabel,
  StatFactValue,
  StatFacts,
  StatLabel,
  StatValue,
} from "#/components/stat.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import {
  FilterChips,
  FilterMenu,
  REPORT_FILTERS,
  SavedExclusions,
  useFilters,
  type Filters,
} from "#/features/filters/index.ts";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import {
  TransactionEditor,
  TransactionEditorSheet,
  useNewTransaction,
} from "#/features/transaction-editor/index.ts";
import { TransactionSearch } from "#/features/transaction-search/index.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { groupByDay } from "#/lib/day-groups.ts";
import { analyticsRange, monthBreakdown, type AnalyticsContext } from "#/lib/breakdown.ts";
import { comparisons } from "#/lib/compare.ts";
import { formatDay, formatMonth, formatShortDate, formatMonthInText } from "#/lib/format-date.ts";
import { formatChange, formatPercent } from "#/lib/format-percent.ts";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import { flowsOf } from "#/lib/ledger.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { localeAtom } from "#/lib/locale.ts";
import { currentMonth, isoDate, monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import { periodEnd } from "#/lib/period-end.ts";
import { transactionOf } from "#/lib/schedule.ts";
import { negate, subtractMoney, type CurrencyInfo, type Money } from "#/lib/money.ts";
import { eachDay, shiftDate } from "#/lib/rates.ts";
import { monthToSearch } from "#/lib/period.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { matchesFilters, pickFilters, soleAccount } from "#/lib/transaction-filters.ts";
import { matchesSearch } from "#/lib/transaction-query.ts";
import { useBudgets } from "#/shared/api/zenmoney/budgets.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { useRateTable } from "#/shared/api/rates/queries.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions, type Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { monthSummary, type Stat as StatData } from "../-lib/month-summary.ts";
import { categorySpending } from "../-lib/category-spending.ts";
import { averageSpending, plannedByDay, spendingByDay } from "../-lib/spending.ts";
import { OverviewTransactions } from "./overview-transactions.tsx";
import { SpendingChart, type CategoryLine } from "./spending-chart.tsx";

const route = getRouteApi("/(app)/overview/");

const spentLevels = {
  low: m.overview_spent_low,
  moderate: m.overview_spent_moderate,
  high: m.overview_spent_high,
  over: m.overview_spent_over,
};

export function OverviewPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const state = useLedger();
  const month = search.month ?? currentMonth(state.ledger?.user.monthStartDay);
  const syncNow = useSyncNow();

  const show = (next: Month) =>
    void navigate({ search: (prev) => ({ ...prev, month: next, day: undefined, to: undefined }) });
  const go = (count: number) => show(shiftMonth(month, count));
  const first = useFirstMonth();
  useHotkey(shortcuts.previousMonth, () => go(-1), {
    ...monthStepOptions,
    enabled: first === undefined || month > first,
  });
  useHotkey(shortcuts.nextMonth, () => go(1), monthStepOptions);
  const base = state.ledger?.instruments.get(state.ledger.currency);
  const filters = useFilters(REPORT_FILTERS);

  return (
    <Page>
      <OverviewHeader month={month} first={first} filters={filters} onMonthChange={show} />
      {state.ledger && (
        <>
          <FilterChips filters={filters} ledger={state.ledger} />
          <SavedExclusions filters={filters} />
        </>
      )}
      {base && state.status === "ready" ? (
        <Month
          ledger={state.ledger}
          base={base}
          month={month}
          first={first}
          filtered={filters.count > 0}
        />
      ) : state.status === "error" ? (
        <Card>
          <CardContent>
            <Alert variant="destructive">
              <WarningIcon />
              <AlertTitle>{m.region_error_title()}</AlertTitle>
              <AlertDescription>{syncErrorMessage(state.error.code)}</AlertDescription>
              <AlertAction>
                <Button variant="secondary" size="sm" onClick={() => syncNow.mutate()}>
                  {m.sync_retry()}
                </Button>
              </AlertAction>
            </Alert>
          </CardContent>
        </Card>
      ) : (
        <OverviewSkeleton />
      )}
    </Page>
  );
}

// The page's controls: what it is narrowed to, what the month is compared with, and the month.
function OverviewHeader({
  month,
  first,
  filters,
  onMonthChange,
}: {
  month: Month;
  first: Month | undefined;
  filters: Filters;
  onMonthChange: (month: Month) => void;
}) {
  const { compare } = route.useSearch();
  const navigate = route.useNavigate();
  const ledger = useLedger().ledger;
  const startDay = ledger?.user.monthStartDay ?? 1;
  const options = comparisons(month, { today: isoDate(new Date()), startDay, first });
  return (
    <PageHeader>
      <PageHeaderTitle>{m.nav_overview()}</PageHeaderTitle>
      <PageHeaderControls>
        {ledger && <FilterMenu filters={filters} ledger={ledger} />}
        <MonthPicker
          month={month}
          first={first}
          onMonthChange={onMonthChange}
          footer={
            ledger && (
              <CompareOptions
                base={compare}
                comparisons={options}
                onBaseChange={(next) =>
                  void navigate({ search: (prev) => ({ ...prev, compare: next }), replace: true })
                }
              />
            )
          }
          className="max-sm:min-w-0 max-sm:flex-1"
        />
      </PageHeaderControls>
    </PageHeader>
  );
}

function Month({
  ledger,
  base,
  month,
  first,
  filtered,
}: {
  ledger: Ledger;
  base: Instrument;
  month: Month;
  first: Month | undefined;
  /** A filter is on: what is about the whole balance is left out. */
  filtered: boolean;
}) {
  const search = route.useSearch();
  const { day, to, q, open, series, compare } = search;
  // the days picked on the chart: one, a range, or none
  const last = to ?? day;
  const picked = (date: string) =>
    day !== undefined && last !== undefined && date >= day && date <= last;
  const newTransaction = useNewTransaction();
  const navigate = route.useNavigate();
  const pickDay = useCallback(
    (date: string | undefined) =>
      void navigate({ search: (prev) => ({ ...prev, day: date, to: undefined }) }),
    [navigate],
  );
  const pickRange = useCallback(
    (from: string, through: string) =>
      void navigate({ search: (prev) => ({ ...prev, day: from, to: through }) }),
    [navigate],
  );
  const closeEditor = useCallback(
    () => void navigate({ search: (prev) => ({ ...prev, open: undefined }) }),
    [navigate],
  );
  const locale = useSelector(localeAtom);
  const startDay = ledger.user.monthStartDay;
  const { accounts, categories, excludeAccounts, excludeCategories } = search;
  const keep = useCallback(
    (t: Transaction) =>
      matchesFilters(t, { accounts, categories, excludeAccounts, excludeCategories }, ledger),
    [accounts, categories, excludeAccounts, excludeCategories, ledger],
  );
  const monthRows = useTransactions(monthRange(month, startDay)).data;
  const current = useMemo(() => monthRows?.filter(keep), [monthRows, keep]);
  const today = isoDate(new Date());
  // what the month is compared with under each base; the page compares with the picked one
  const options = useMemo(
    () => comparisons(month, { today, startDay, first }),
    [month, today, startDay, first],
  );
  const compared = compare && options[compare];
  // the year before the month, which every base falls in, so switching bases loads nothing new
  const earliest = shiftMonth(month, -12);
  const earlierRows = useTransactions({
    from: monthRange(earliest, startDay).from,
    to: monthRange(month, startDay).from,
  }).data;
  const earlier = useMemo(() => earlierRows?.filter(keep), [earlierRows, keep]);
  const budgets = useBudgets(month, month).data;
  const markers = useReminderMarkers(monthRange(month, startDay)).data;
  // Each amount at the rate of its own date, as Breakdown and Trends convert it, so this month reads
  // the same there. Until the rates arrive its dates convert at ZenMoney's current rate.
  const range = useMemo(
    () => analyticsRange(earliest, month, today, startDay),
    [earliest, month, today, startDay],
  );
  const rates = useRateTable({
    ledger,
    base,
    first: range.first,
    last: range.last,
    today,
  }).table;
  const analytics = useMemo(
    (): AnalyticsContext => ({
      accountsById: ledger.accountsById,
      tagsById: ledger.tagsById,
      merchantsById: ledger.merchantsById,
      rates,
      monthStartDay: startDay,
    }),
    [ledger, rates, startDay],
  );
  const actual = useMemo(() => current?.filter((t) => t.date <= today), [current, today]);
  const summary = useMemo(
    () =>
      actual && earlier
        ? monthSummary(
            actual,
            (compared?.ranges ?? []).map((r) =>
              earlier.filter((t) => t.date >= r.from && t.date < r.to),
            ),
            analytics,
          )
        : null,
    [actual, earlier, compared, analytics],
  );
  // Will the money last: only the month running now has an end still ahead. It is about the whole
  // balance, so a filtered screen leaves it out rather than mix the two.
  const end = useMemo(
    () =>
      markers && !filtered && month === currentMonth(startDay)
        ? periodEnd(
            ledger.accounts,
            markers,
            monthRange(month, startDay),
            ledger.currency,
            ledger.instruments,
          )
        : null,
    [markers, filtered, month, startDay, ledger],
  );
  const charts = useMemo(() => {
    if (!current || !actual || !earlier) return null;
    const spending = spendingByDay(actual, month, analytics, today);
    // the plan is filtered as the transactions are
    const plans = (markers ?? []).filter((p) => keep(transactionOf(p, p.date)));
    const bases = compared?.months ?? [];
    return {
      income: monthBreakdown(actual, month, "income", "category", analytics),
      expenses: monthBreakdown(actual, month, "expense", "category", analytics),
      spending,
      planned: plannedByDay(
        plans,
        month,
        analytics,
        today,
        spending.at(-1)?.total ?? { units: 0, instrument: analytics.rates.base },
        current,
        filtered ? undefined : budgets,
      ),
      // the base's line runs its whole months; a typical month's is their average, day by day
      before: averageSpending(
        bases.map((b) => spendingByDay(earlier, b, analytics)),
        analytics.rates.base,
      ),
      expensesBefore: bases.map((b) =>
        monthBreakdown(earlier, b, "expense", "category", analytics),
      ),
    };
  }, [
    current,
    actual,
    earlier,
    compared,
    markers,
    budgets,
    filtered,
    keep,
    month,
    analytics,
    today,
  ]);
  // The categories to draw beside the month's line: every one the month or its base spent on,
  // this month's largest first, and the lines of those picked. Uncategorised spending is not one.
  const categoryLines = useMemo(() => {
    if (!charts || !current || !earlier) return null;
    const { expenses, expensesBefore } = charts;
    const all = [
      ...new Map(
        [expenses, ...expensesBefore].flatMap((b) =>
          b.groups
            .filter((g) => g.key !== "")
            .map((g) => {
              const { label, color } = lineOf(b, g, ledger);
              return [g.key, { key: g.key, label, color }] as const;
            }),
        ),
      ).values(),
    ];
    const both = [...current, ...earlier];
    const shown = all
      .filter((c) => series?.includes(c.key))
      .map((c): CategoryLine => ({
        ...c,
        previousColor: `color-mix(in oklab, ${c.color} 50%, var(--surface))`,
        ...categorySpending(both, expenses, expensesBefore, c.key, analytics, today),
      }));
    return { all, shown };
  }, [charts, current, earlier, ledger, series, analytics, today]);
  const toggleCategory = (key: string, on: boolean) =>
    void navigate({
      search: (prev) => {
        const rest = (prev.series ?? []).filter((k) => k !== key);
        return { ...prev, series: on ? [...rest, key] : rest.length ? rest : undefined };
      },
      replace: true,
    });
  const query = q ?? "";
  const groups = useMemo(() => {
    if (!current) return [];
    const listed = current.filter(
      (t) => (!day || picked(t.date)) && matchesSearch(t, query, ledger),
    );
    return groupByDay(listed, {
      currency: ledger.currency,
      rates: ledger.instruments,
      accountsById: ledger.accountsById,
    });
  }, [current, day, last, query, ledger]);
  // the picked day as a whole, whatever the search: what it spent, earned, and the two together
  const dayFlows = useMemo(
    () =>
      current && day
        ? flowsOf(
            current.filter((t) => picked(t.date)),
            {
              currency: ledger.currency,
              rates: ledger.instruments,
              accountsById: ledger.accountsById,
            },
          )
        : null,
    [current, day, last, ledger],
  );
  if (!current || !summary || !charts) return <OverviewSkeleton />;

  const main = ledger.currencyOf(ledger.currency);
  const borrowed = summary.loans.total.units < 0;
  const spent = summary.expenses.ofIncome;
  // Whether the ledger has ever had a loan, archived ones too. It depends on the ledger alone, never
  // on the month, so paging through months never adds or drops a column.
  const hasLoans = [...ledger.accountsById.values()].some((a) => accountGroup(a) === "loans");
  // like `hasLoans`, from the ledger alone: the line under Expenses never comes and goes by month
  const hasOptional = [...ledger.tagsById.values()].some((t) => t.required === false);
  const before = compared && comparedName(month, compared, locale);
  const comparison = (stat: StatData) =>
    before !== undefined &&
    (stat.change === null
      ? m.overview_no_comparison()
      : Math.round(stat.change * 100) === 0
        ? m.overview_same({ month: before })
        : m.overview_vs({ change: formatChange(stat.change, locale), month: before }));
  const { from: monthFrom, to: monthTo } = monthRange(month, startDay);
  const daysInMonth = eachDay(monthFrom, shiftDate(monthTo, -1)).length;
  const baseLabel = compared && comparedLabel(compared, locale);
  const monthName = formatMonthInText(month, locale);

  return (
    <>
      {/* the month's figures, a card each (DESIGN.md, Overview) */}
      <StatCards>
        <StatCard>
          <StatLabel>{m.overview_income()}</StatLabel>
          <StatValue>
            <Amount value={summary.income.total} currency={main} tone="income" size="headline" />
          </StatValue>
          {compared && <StatDetail>{comparison(summary.income)}</StatDetail>}
        </StatCard>
        <StatCard>
          <StatLabel>{m.overview_expenses()}</StatLabel>
          <StatValue>
            <Amount value={summary.expenses.total} currency={main} size="headline" />
          </StatValue>
          {compared && <StatDetail>{comparison(summary.expenses)}</StatDetail>}
          {(hasOptional || hasLoans) && (
            <StatFacts>
              {/* the part on categories ZenMoney marks as optional, once any category is */}
              {hasOptional && (
                <StatFact>
                  <StatFactLabel>{m.overview_optional()}</StatFactLabel>
                  <StatFactValue>
                    <Amount
                      value={summary.expenses.optional}
                      currency={main}
                      tone="muted"
                      size="label"
                    />
                  </StatFactValue>
                </StatFact>
              )}
              {/* What went to loans, on top of the expenses: a payment shrinks a debt rather
                        than buying anything, but the money is gone all the same. Shown in every
                        month of a ledger that has a loan, so a month without a payment reads 0. A
                        month that borrowed more than it repaid shows the amount borrowed. */}
              {hasLoans && (
                <StatFact>
                  <StatFactLabel>
                    {borrowed ? m.overview_borrowed() : m.overview_loans()}
                  </StatFactLabel>
                  <StatFactValue>
                    <Amount
                      value={borrowed ? negate(summary.loans.total) : summary.loans.total}
                      currency={main}
                      tone="muted"
                      size="label"
                    />
                  </StatFactValue>
                </StatFact>
              )}
            </StatFacts>
          )}
        </StatCard>
        {/* Expenses as a part of income, and the same in dots: loans are not in it, as they
              are not in Expenses. A month nothing came in has no share to show. */}
        <StatCard>
          <StatLabel>{m.overview_spent()}</StatLabel>
          <StatValue>{spent === null ? "—" : formatPercent(spent, locale)}</StatValue>
          <StatDetail className="mb-1">
            {spent === null ? m.overview_spent_no_income() : spentLevels[spendLevel(spent)]()}
            {spent !== null &&
              before !== undefined &&
              summary.expenses.previousOfIncome !== null && (
                <>
                  {" · "}
                  {m.overview_spent_compared({
                    share: formatPercent(summary.expenses.previousOfIncome, locale),
                    month: before,
                  })}
                </>
              )}
          </StatDetail>
          <SpendMeter value={spent} aria-label={m.overview_spent()} className="mt-auto" />
        </StatCard>
        {/* The month's result: income − expenses − loans, how much the money grew, cards and
              savings together. Under it, where the result sits: moving money between a card and a
              deposit changes those two, never the result. */}
        <StatCard>
          <StatLabel>{m.overview_result()}</StatLabel>
          <StatValue>
            <Amount
              value={summary.result.total}
              currency={main}
              tone={summary.result.total.units < 0 ? "negative" : "plain"}
              size="headline"
              signed
            />
          </StatValue>
          <StatFacts>
            <StatFact>
              <StatFactLabel>{m.overview_result_savings()}</StatFactLabel>
              <StatFactValue>
                <Amount
                  value={summary.result.inSavings}
                  currency={main}
                  tone="muted"
                  size="label"
                  signed
                />
              </StatFactValue>
            </StatFact>
            <StatFact>
              <StatFactLabel>{m.overview_result_accounts()}</StatFactLabel>
              <StatFactValue>
                <Amount
                  value={summary.result.onAccounts}
                  currency={main}
                  tone="muted"
                  size="label"
                  signed
                />
              </StatFactValue>
            </StatFact>
          </StatFacts>
        </StatCard>
      </StatCards>

      <Card>
        <CardHeader>
          <CardTitle>{m.overview_spending()}</CardTitle>
          <CardAction className="flex flex-wrap items-center gap-4 type-label font-normal text-muted-foreground">
            {end && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-foreground">
                <span className="text-muted-foreground">{m.plan_safe_to_spend()}</span>
                <Amount
                  value={end.free}
                  currency={main}
                  tone={end.free.units < 0 ? "negative" : "income"}
                  size="label"
                />
              </span>
            )}
            <span className="flex items-center gap-2">
              <ChartSwatch color="var(--on-surface)" />
              {formatMonth(month, locale)}
            </span>
            {charts.planned.length > 0 && (
              <span className="flex items-center gap-2 max-sm:hidden">
                <ChartSwatch color="var(--on-surface)" shape="dashed" />
                {m.overview_planned()}
              </span>
            )}
            {baseLabel !== undefined && (
              <span className="flex items-center gap-2 max-sm:hidden">
                <ChartSwatch color="var(--on-surface-variant)" shape="dashed" />
                {baseLabel}
              </span>
            )}
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {categoryLines && categoryLines.all.length > 0 && (
            <ChartLegend aria-label={m.overview_spending_categories()}>
              {categoryLines.all.map((c) => (
                <Toggle
                  key={c.key}
                  variant="outline"
                  size="sm"
                  pressed={series?.includes(c.key) ?? false}
                  onPressedChange={(on) => toggleCategory(c.key, on)}
                >
                  <ChartSwatch color={c.color} />
                  {c.label}
                </Toggle>
              ))}
            </ChartLegend>
          )}
          <SpendingChart
            current={charts.spending}
            categories={categoryLines?.shown ?? []}
            planned={charts.planned}
            previous={charts.before}
            daysInMonth={daysInMonth}
            currency={main}
            monthName={monthName}
            previousName={baseLabel ?? ""}
            periodEnd={end}
            day={day}
            to={to}
            onDayChange={pickDay}
            onRangeChange={pickRange}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            {day && to
              ? `${formatShortDate(day, locale)} – ${formatShortDate(to, locale)}`
              : day
                ? formatDay(day, locale)
                : m.nav_transactions()}
          </CardTitle>
          {dayFlows && (
            <CardDescription>
              <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 type-label font-normal">
                <div className="flex items-center gap-1.5">
                  <dt>{m.overview_day_spent()}</dt>
                  <dd>
                    <Amount value={dayFlows.expenses.money} currency={main} size="label" />
                  </dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <dt>{m.overview_day_earned()}</dt>
                  <dd>
                    <Amount
                      value={dayFlows.income.money}
                      currency={main}
                      tone="income"
                      size="label"
                    />
                  </dd>
                </div>
                {/* earned minus spent: transfers and debts are in neither */}
                <div className="flex items-center gap-1.5">
                  <dt>{m.overview_day_net()}</dt>
                  <dd>
                    <DayNet
                      value={subtractMoney(dayFlows.income.money, dayFlows.expenses.money)}
                      currency={main}
                    />
                  </dd>
                </div>
              </dl>
            </CardDescription>
          )}
          <CardAction>
            {/* Pulled out by the button's own padding, so its label ends on the amounts' edge
                and the header keeps the title's height. */}
            {day ? (
              <Button
                variant="ghost"
                size="sm"
                className="-my-1.5 -mr-3.5"
                onClick={() =>
                  void navigate({ search: (prev) => ({ ...prev, day: undefined, to: undefined }) })
                }
              >
                <XIcon data-icon="inline-start" />
                {m.overview_clear_day()}
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="-my-1.5 -mr-3.5"
                render={
                  <Link
                    to="/transactions"
                    search={{ ...pickFilters(search), ...monthToSearch(month, startDay), q }}
                  />
                }
                nativeButton={false}
              >
                {m.overview_all_transactions()}
              </Button>
            )}
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 px-0">
          <TransactionSearch
            value={q ?? ""}
            onChange={(next) =>
              void navigate({
                search: (prev) => ({ ...prev, q: next || undefined }),
                replace: true,
              })
            }
            className="px-(--card-spacing) sm:max-w-[calc(24rem+2*var(--card-spacing))]"
          />
          <OverviewTransactions
            key={`${month}:${day ?? ""}:${to ?? ""}:${q ?? ""}`}
            groups={groups}
            days={!day || to !== undefined}
            ledger={ledger}
            search={{ ...pickFilters(search), ...monthToSearch(month, startDay), q }}
            monthCount={current.length}
            empty={
              <Empty className="py-0">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    {q ? <MagnifyingGlassIcon /> : <TrayIcon />}
                  </EmptyMedia>
                  <EmptyTitle>
                    {q
                      ? m.tx_empty_search_title({ query: q })
                      : day
                        ? m.overview_empty_day_title()
                        : m.tx_empty_month_title({ month: monthName })}
                  </EmptyTitle>
                  <EmptyDescription>
                    {q
                      ? m.overview_empty_search_description()
                      : day
                        ? m.overview_empty_day_description()
                        : m.tx_empty_description()}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  {q ? (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        void navigate({ search: (prev) => ({ ...prev, q: undefined }) })
                      }
                    >
                      {m.tx_clear_search()}
                    </Button>
                  ) : (
                    <Button onClick={newTransaction}>
                      <PlusIcon data-icon="inline-start" />
                      {m.transactions_new()}
                    </Button>
                  )}
                </EmptyContent>
              </Empty>
            }
          />
        </CardContent>
      </Card>

      {/* A row opens its transaction here, in the editor as a sheet, rather than leaving for
          Transactions; `open` is a detail in history, so Back closes it too. */}
      {open && (
        <TransactionEditorSheet onClose={closeEditor}>
          <TransactionEditor
            key={open}
            ledger={ledger}
            open={open}
            account={soleAccount(search)}
            focusAmount
            onClose={closeEditor}
          />
        </TransactionEditorSheet>
      )}

      <div className="grid gap-3 max-sm:gap-2 xl:grid-cols-2">
        {(
          [
            [m.overview_came_from(), charts.income, m.overview_income()],
            [m.overview_went(), charts.expenses, m.overview_expenses()],
          ] as const
        ).map(([heading, b, caption]) => (
          <Card key={heading}>
            <CardHeader>
              <CardTitle>{heading}</CardTitle>
            </CardHeader>
            <CardContent>
              <BreakdownBlock
                breakdown={b}
                ledger={ledger}
                title={caption}
                detail={formatMonth(month, locale)}
                donutSize={200}
              />
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}

/** A day's net: a gain in green with its +, a loss in plain ink with its minus. */
function DayNet({ value, currency }: { value: Money; currency: CurrencyInfo }) {
  return (
    <Amount
      value={value}
      currency={currency}
      tone={value.units > 0 ? "income" : "plain"}
      signed
      size="label"
    />
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-3 max-sm:gap-2" aria-busy aria-label={m.status_loading()}>
      <StatCards>
        {[0, 1, 2, 3].map((stat) => (
          <StatCard key={stat}>
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-4 w-24" />
          </StatCard>
        ))}
      </StatCards>
      <Card>
        <CardContent className="flex flex-col">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex h-row items-center gap-4">
              <Skeleton className="size-chip rounded-full" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
