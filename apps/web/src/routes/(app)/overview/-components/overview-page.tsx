import { lineOf } from "#/components/breakdown/items.ts";
import { categorySpending } from "../-lib/category-spending.ts";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  IoAdd,
  IoChevronDown,
  IoChevronForward,
  IoClose,
  IoFileTray,
  IoWarning,
} from "react-icons/io5";
import { useCallback, useMemo } from "react";

import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import { CompareOptions, comparedLabel, comparedName } from "#/components/compare-picker.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
import { RepaymentsMenu } from "#/components/repayments-menu.tsx";
import { BreakdownBlock } from "#/components/breakdown/breakdown-block.tsx";
import { useShown } from "#/components/layout-parts.ts";
import { BlocksMenu, PageBlocks } from "#/components/page-blocks.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderControls,
  PageHeaderTitle,
  PageToolbar,
} from "#/components/page.tsx";
import { BarsSkeleton, RingSkeleton } from "#/components/skeletons.tsx";
import {
  StatAction,
  StatCard,
  StatCards,
  StatDetail,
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
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import {
  FilterChips,
  FilterMenu,
  REPORT_FILTERS,
  SavedExclusions,
  useFilters,
} from "#/features/filters/index.ts";
import type { Filters } from "#/features/filters/index.ts";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import {
  NewTransactionButton,
  TransactionEditor,
  TransactionEditorSheet,
  useNewTransaction,
} from "#/features/transaction-editor/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "#/hooks/use-today.ts";
import { groupByDay } from "#/lib/day-groups.ts";
import { analyticsRange, monthBreakdown } from "#/lib/breakdown.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { comparisons } from "#/lib/compare.ts";
import { includeCreditPayments } from "#/lib/device-preferences.ts";
import { formatDay, formatMonth, formatShortDate, formatMonthInText } from "#/lib/format-date.ts";
import { formatChange } from "#/lib/format-percent.ts";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import { flowsOf } from "#/lib/ledger.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { localeAtom } from "#/lib/locale.ts";
import { monthRange, shiftMonth } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import { balancePath, periodEnd } from "#/lib/period-end.ts";
import { transactionOf } from "#/lib/schedule.ts";
import { payeeWebsites } from "#/lib/merchant-usage.ts";
import { subtractMoney } from "#/lib/money.ts";
import type { CurrencyInfo, Money } from "#/lib/money.ts";
import { eachDay, shiftDate } from "#/lib/rates.ts";
import { monthToSearch } from "#/lib/period.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { matchesFilters, pickFilters, soleAccount } from "#/lib/transaction-filters.ts";
import { useBudgets } from "#/shared/api/zenmoney/budgets.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { useRateTable } from "#/shared/api/rates/queries.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { monthSummary } from "#/lib/month-summary.ts";
import type { Stat as StatData } from "#/lib/month-summary.ts";
import { averageSpending, plannedByDay, spendingByDay } from "../-lib/spending.ts";
import { ComingUp } from "./coming-up.tsx";
import { NetCard, ProjectedCard } from "./month-figures.tsx";
import { OverviewTransactions } from "./overview-transactions.tsx";
import { SpendingChart } from "./spending-chart.tsx";
import type { CategoryLine } from "./spending-chart.tsx";

const route = getRouteApi("/(app)/overview/");

const FIGURES = ["income", "expenses", "projected"] as const;

export function OverviewPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const state = useLedger();
  const now = useCurrentMonth(state.ledger?.user.monthStartDay);
  const month = search.month ?? now;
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
          <PageToolbar>
            <FilterChips filters={filters} ledger={state.ledger} />
            <SavedExclusions filters={filters} />
          </PageToolbar>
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
              <IoWarning />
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
  const options = comparisons(month, { today: useToday(), startDay, first });
  return (
    <PageHeader>
      <PageHeaderTitle>
        <span className="sr-only">{m.nav_overview()}</span>
        <MonthPicker
          title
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
        />
      </PageHeaderTitle>
      <PageHeaderControls>
        {ledger && <FilterMenu filters={filters} ledger={ledger} />}
      </PageHeaderControls>
      <PageHeaderActions>
        <NewTransactionButton />
      </PageHeaderActions>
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
  const { day, to, open, series, compare } = search;
  const creditPayments = useSelector(includeCreditPayments.atom);
  // the days picked on the chart: one, a range, or none
  const last = to ?? day;
  const picked = useCallback(
    (date: string) => day !== undefined && last !== undefined && date >= day && date <= last,
    [day, last],
  );
  const shown = useShown("figures");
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
  const openPlanned = useCallback(
    (date: string) =>
      void navigate({
        to: "/schedule",
        search: (prev) => ({ ...pickFilters(prev), day: date }),
      }),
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
  const today = useToday();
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
  // Each amount at the rate of its own date, as Breakdown and Net worth convert it, so this month reads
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
  const payeeDomain = useMemo(
    () =>
      payeeWebsites(
        ledger.merchants,
        [...(monthRows ?? []), ...(earlierRows ?? [])],
        ledger.accountsById,
      ),
    [ledger.merchants, ledger.accountsById, monthRows, earlierRows],
  );
  const analytics = useMemo(
    (): AnalyticsContext => ({
      accountsById: ledger.accountsById,
      tagsById: ledger.tagsById,
      merchantsById: ledger.merchantsById,
      rates,
      monthStartDay: startDay,
      payeeDomain,
    }),
    [ledger, rates, startDay, payeeDomain],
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
  const running = month === useCurrentMonth(startDay);
  // Will the money last: only the month running now has an end still ahead. It is about the whole
  // balance, so a filtered screen leaves it out rather than mix the two.
  const end = useMemo(
    () =>
      markers && !filtered && running
        ? periodEnd(
            ledger.accounts,
            markers,
            monthRange(month, startDay),
            ledger.currency,
            ledger.instruments,
          )
        : null,
    [markers, filtered, running, month, startDay, ledger],
  );
  // the same figure day by day, for the line in its popover
  const days = useMemo(
    () =>
      end && markers && monthRows
        ? balancePath(
            end,
            monthRows,
            markers,
            monthRange(month, startDay),
            today,
            ledger.instruments,
          )
        : null,
    [end, markers, monthRows, month, startDay, today, ledger],
  );
  const charts = useMemo(() => {
    if (!current || !actual || !earlier) {
      return null;
    }
    const spending = spendingByDay(actual, month, analytics, today);
    // the plan is filtered as the transactions are
    const plans = (markers ?? []).filter((p) => keep(transactionOf(p, p.date)));
    const bases = compared?.months ?? [];
    return {
      expenses: monthBreakdown(actual, month, "expense", "category", analytics),
      expensesBefore: bases.map((b) =>
        monthBreakdown(earlier, b, "expense", "category", analytics),
      ),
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
  const expensesWithCredit = useMemo(
    () =>
      creditPayments && actual && earlier
        ? monthBreakdown([...actual, ...earlier], month, "expense", "category", analytics, {
            includeCreditPayments: true,
            compare: compared?.ranges ?? [],
          })
        : null,
    [creditPayments, actual, earlier, month, analytics, compared],
  );
  // The categories to draw beside the month's line: every one the month or its base spent on,
  // this month's largest first, and the lines of those picked. Uncategorised spending is not one.
  const categoryLines = useMemo(() => {
    if (!charts || !current || !earlier) {
      return null;
    }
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
    const picked = all.filter((c) => series?.includes(c.key));
    const shown = picked.map((c): CategoryLine => ({
      ...c,
      previousColor: `color-mix(in oklab, ${c.color} 50%, var(--card))`,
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
  const groups = useMemo(() => {
    if (!current) {
      return [];
    }
    const listed = day ? current.filter((t) => picked(t.date)) : current;
    return groupByDay(listed, {
      currency: ledger.currency,
      rates: ledger.instruments,
      accountsById: ledger.accountsById,
    });
  }, [current, day, picked, ledger]);
  // the picked day as a whole: what it spent, earned, and the two together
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
    [current, day, picked, ledger],
  );
  if (!current || !summary || !charts) {
    return <OverviewSkeleton />;
  }

  const main = ledger.currencyOf(ledger.currency);
  // Whether the ledger has ever had a loan, archived ones too: the net then always names loans,
  // whatever the month.
  const hasLoans = [...ledger.accountsById.values()].some((a) => accountGroup(a) === "loans");
  const before = compared && comparedName(month, compared, locale);
  const comparison = (stat: StatData) =>
    before !== undefined &&
    (stat.change === null
      ? m.overview_no_comparison()
      : Math.round(stat.change * 100) === 0
        ? m.overview_same({ month: before })
        : m.overview_vs({ change: formatChange(stat.change, locale), month: before }));
  const { from: monthFrom, to: monthTo } = monthRange(month, startDay);
  const monthEnd = shiftDate(monthTo, -1);
  const daysInMonth = eachDay(monthFrom, monthEnd).length;
  // the line runs the base's whole month, whatever part of it the figures above count
  const baseLabel = compared && comparedLabel({ ...compared, days: undefined }, locale);
  const monthName = formatMonthInText(month, locale);

  return (
    <>
      <BlocksMenu page="overview">
        <PageBlocks
          page="overview"
          pairs={[["transactions", "coming"]]}
          blocks={{
            // the month's figures, a card each (DESIGN.md, Overview)
            figures: FIGURES.some(shown) && (
              <StatCards>
                {(
                  [
                    [
                      "income",
                      "income",
                      m.overview_income(),
                      m.overview_income_by(),
                      summary.income,
                    ],
                    [
                      "expenses",
                      undefined,
                      m.overview_expenses(),
                      m.overview_expenses_by(),
                      expensesWithCredit ?? summary.expenses,
                    ],
                  ] as const
                ).map(
                  ([id, kind, label, action, stat]) =>
                    shown(id) && (
                      <StatCard key={id}>
                        <StatLabel>{label}</StatLabel>
                        <StatValue>
                          <Amount
                            value={stat.total}
                            currency={main}
                            tone={kind === "income" ? "income" : "plain"}
                            size="headline"
                          />
                        </StatValue>
                        {compared && <StatDetail>{comparison(stat)}</StatDetail>}
                        <StatAction
                          opens="page"
                          aria-label={action}
                          render={
                            <Link
                              to="/analytics"
                              search={{
                                ...pickFilters(search),
                                month: search.month,
                                compare,
                                kind,
                              }}
                            />
                          }
                        />
                      </StatCard>
                    ),
                )}
                {shown("projected") &&
                  (end && days ? (
                    <ProjectedCard
                      summary={summary}
                      end={end}
                      days={days}
                      today={today}
                      date={monthEnd}
                      currency={main}
                      dated={compared !== undefined}
                    />
                  ) : (
                    <NetCard summary={summary} loans={hasLoans} currency={main} />
                  ))}
              </StatCards>
            ),
            spending: (
              <Card>
                <CardHeader>
                  <CardTitle>
                    <Link
                      className="inline-flex items-center gap-1 rounded-md hover:underline"
                      to="/analytics"
                      search={{ ...pickFilters(search), month: search.month, compare }}
                      title={m.nav_breakdown()}
                    >
                      {m.overview_spending()}
                      <IoChevronForward className="size-4 text-muted-foreground" />
                    </Link>
                  </CardTitle>
                  <CardAction className="-mr-2">
                    <RepaymentsMenu />
                  </CardAction>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col">
                  <BreakdownBlock
                    breakdown={expensesWithCredit ?? charts.expenses}
                    ledger={ledger}
                    title={
                      creditPayments ? m.overview_expenses_with_credit() : m.overview_expenses()
                    }
                    detail={formatMonth(month, locale)}
                    steady
                    short
                    donutSize={260}
                    className="flex-1"
                  />
                </CardContent>
              </Card>
            ),
            daily: (
              <Card>
                <CardHeader>
                  <CardTitle>{m.block_spending_daily()}</CardTitle>
                  {categoryLines && categoryLines.all.length > 0 && (
                    <CardAction className="-mr-3.5">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="quiet"
                              size="sm"
                              aria-label={m.overview_spending_categories()}
                            />
                          }
                        >
                          {m.categories_title()}
                          <IoChevronDown data-icon="inline-end" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="max-h-80 w-max min-w-56">
                          {categoryLines.all.map((c) => (
                            <DropdownMenuCheckboxItem
                              key={c.key}
                              variant="box"
                              closeOnClick={false}
                              checked={series?.includes(c.key) ?? false}
                              onCheckedChange={(on) => toggleCategory(c.key, on)}
                            >
                              <ChartSwatch color={c.color} shape="block" />
                              {c.label}
                            </DropdownMenuCheckboxItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </CardAction>
                  )}
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  {/* only what is drawn; the menu above adds a category's line */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 type-label font-normal text-muted-foreground">
                    <span className="flex items-center gap-2">
                      <ChartSwatch color="var(--on-surface)" />
                      {formatMonth(month, locale)}
                    </span>
                    {charts.planned.length > 0 && (
                      <span className="flex items-center gap-2">
                        <ChartSwatch color="var(--on-surface)" shape="dashed" />
                        {m.overview_planned()}
                      </span>
                    )}
                    {/* a phone has no room for it here: the tooltip names it */}
                    {baseLabel !== undefined && (
                      <span className="flex items-center gap-2 max-sm:hidden">
                        <ChartSwatch color="var(--on-surface-variant)" shape="dashed" />
                        {baseLabel}
                      </span>
                    )}
                    {categoryLines?.shown.map((c) => (
                      <span key={c.key} className="flex items-center gap-2">
                        <ChartSwatch color={c.color} />
                        {c.label}
                      </span>
                    ))}
                  </div>
                  <SpendingChart
                    categories={categoryLines?.shown ?? []}
                    periodEnd={end}
                    current={charts.spending}
                    planned={charts.planned}
                    previous={charts.before}
                    daysInMonth={daysInMonth}
                    currency={main}
                    monthName={monthName}
                    previousName={baseLabel}
                    day={day}
                    to={to}
                    onDayChange={pickDay}
                    onRangeChange={pickRange}
                    onPlannedDay={openPlanned}
                  />
                </CardContent>
              </Card>
            ),
            transactions: (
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
                        className="-mr-3.5"
                        onClick={() =>
                          void navigate({
                            search: (prev) => ({ ...prev, day: undefined, to: undefined }),
                          })
                        }
                      >
                        <IoClose data-icon="inline-start" />
                        {m.overview_clear_day()}
                      </Button>
                    ) : (
                      <Button
                        variant="quiet"
                        size="xs"
                        className="-mr-2"
                        render={
                          <Link
                            to="/transactions"
                            search={{ ...pickFilters(search), ...monthToSearch(month, startDay) }}
                          />
                        }
                        nativeButton={false}
                      >
                        {m.overview_all_transactions()}
                        <IoChevronForward data-icon="inline-end" />
                      </Button>
                    )}
                  </CardAction>
                </CardHeader>
                <CardContent className="flex flex-col gap-2">
                  <OverviewTransactions
                    groups={groups}
                    days={!day || to !== undefined}
                    ledger={ledger}
                    search={{
                      ...pickFilters(search),
                      ...(day ? { from: day, to: to ?? day } : monthToSearch(month, startDay)),
                    }}
                    empty={
                      <Empty className="py-0">
                        <EmptyHeader>
                          <EmptyMedia variant="icon">
                            <IoFileTray />
                          </EmptyMedia>
                          <EmptyTitle>
                            {day
                              ? m.overview_empty_day_title()
                              : m.tx_empty_month_title({ month: monthName })}
                          </EmptyTitle>
                        </EmptyHeader>
                        <EmptyContent>
                          <Button onClick={newTransaction}>
                            <IoAdd data-icon="inline-start" />
                            {m.transactions_new()}
                          </Button>
                        </EmptyContent>
                      </Empty>
                    }
                  />
                </CardContent>
              </Card>
            ),
            coming: running && (
              <ComingUp
                ledger={ledger}
                matches={keep}
                filters={{ accounts, categories, excludeAccounts, excludeCategories }}
              />
            ),
          }}
        />
      </BlocksMenu>

      {/* A row opens its transaction here, in the editor as a sheet, rather than leaving for
          Transactions; `open` is a detail in history, so Back closes it too. */}
      {open && (
        <TransactionEditorSheet fullScreen onClose={closeEditor}>
          <TransactionEditor
            key={open}
            ledger={ledger}
            open={open}
            account={soleAccount(search, ledger.joined)}
            focusAmount
            onClose={closeEditor}
          />
        </TransactionEditorSheet>
      )}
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
    <div className="flex flex-col gap-10" aria-busy aria-label={m.status_loading()}>
      <StatCards>
        {[0, 1, 2].map((stat) => (
          <StatCard key={stat}>
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-8 w-44 max-w-full" />
          </StatCard>
        ))}
      </StatCards>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-28" />
        </CardHeader>
        <CardContent>
          <RingSkeleton rows={6} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-36" />
        </CardHeader>
        <CardContent>
          <BarsSkeleton className="h-60" />
        </CardContent>
      </Card>
    </div>
  );
}
