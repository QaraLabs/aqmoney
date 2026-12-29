import { WarningIcon } from "@phosphor-icons/react";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import {
  Page,
  PageHeader,
  PageHeaderControls,
  PageHeaderTitle,
  PageToolbar,
} from "#/components/page.tsx";
import { useBlocks } from "#/components/layout-parts.ts";
import { BlocksMenu, PageBlocks } from "#/components/page-blocks.tsx";
import { PeriodPicker } from "#/components/period-picker.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import {
  FilterChips,
  FilterMenu,
  REPORT_FILTERS,
  SavedExclusions,
  useFilters,
} from "#/features/filters/index.ts";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { firstDatedDay } from "#/lib/ledger.ts";
import { hiddenGroups } from "#/lib/device-preferences.ts";
import { formatDate } from "#/lib/format-date.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { ratio, subtractMoney, sumMoney } from "#/lib/money.ts";
import { currentMonth, isoDate, monthOf, monthsBetween, shiftMonth } from "#/lib/month.ts";
import { netWorthByMonth } from "#/lib/net-worth.ts";
import {
  periodFromSearch,
  periodToSearch,
  RANGE_PRESETS,
  resolvePeriod,
  TRENDS_DEFAULT_PERIOD,
  type DateRange,
  type Period,
} from "#/lib/period.ts";
import { shiftDate } from "#/lib/rates.ts";
import { activeFilters, type TransactionFilters } from "#/lib/transaction-filters.ts";
import { ACCOUNT_GROUPS, type AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers, useReminders } from "#/shared/api/zenmoney/reminders.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import type { BlockId } from "#/lib/layout.ts";
import { m } from "#/shared/i18n/messages.js";

import { balanceHistoryRows, cashflowByMonth } from "../-lib/trends.ts";
import { forecastOf } from "../-lib/forecast.ts";
import { loanProgress } from "../-lib/loans.ts";
import { RUNWAY_MONTHS, runwayMonths, runwayOf } from "../-lib/runway.ts";
import {
  FORECAST_AHEAD,
  FORECAST_DEFAULT,
  TREND_TABS,
  type ForecastAhead,
  type TrendTab,
} from "../-lib/view.ts";
import { BalanceHistory } from "./balance-history.tsx";
import { CashflowChart } from "./cashflow-chart.tsx";
import { ForecastCard } from "./forecast-card.tsx";
import { LoansCard } from "./loans-card.tsx";
import { NetWorthChart } from "./net-worth-chart.tsx";
import { RunwayStat } from "./runway-stat.tsx";

// Trends (DESIGN.md, Trends): net worth by month, income against expenses with the amount kept,
// and balance history, over the period in the URL. The period is the page's one switch; the charts
// draw the months it touches (from the user's month start day), and count only its days.

const route = getRouteApi("/(app)/trends/");

const TAB_BLOCKS = {
  summary: ["networth", "cashflow"],
  accounts: ["balances"],
  ahead: ["forecast", "loans"],
} as const satisfies Record<TrendTab, readonly BlockId<"trends">[]>;

export function TrendsPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const state = useLedger();
  const syncNow = useSyncNow();
  const today = isoDate(new Date());
  const period = periodFromSearch(search, {
    presets: RANGE_PRESETS,
    fallback: TRENDS_DEFAULT_PERIOD,
    today,
  });
  // the first day anything happened, where the calendar starts and All opens
  const transactions = useTransactions().data;
  const oldest = useMemo(() => firstDatedDay(transactions ?? []), [transactions]);
  const startDay = state.ledger?.user.monthStartDay ?? 1;
  const resolve = (of: Period) =>
    resolvePeriod(of, { today, first: oldest, unit: "month", startDay });
  const range = resolve(period);
  // everything is valued in the main currency, which always has its instrument row
  const base = state.ledger?.instruments.get(state.ledger.currency);
  const filters = useFilters(REPORT_FILTERS);
  // a filter leaves only the chart that adds up rows, which is on the first tab
  const narrowed = activeFilters(search) > 0;
  const tab = narrowed ? "summary" : (search.tab ?? "summary");

  return (
    <Page>
      <PageHeader>
        {/* the switch follows the title, so the title does not push it to the end */}
        <PageHeaderTitle className="mr-0">{m.nav_trends()}</PageHeaderTitle>
        {!narrowed && (
          <SegmentedControl
            aria-label={m.trends_view()}
            values={TREND_TABS}
            value={tab}
            onValueChange={(next) =>
              void navigate({
                search: (prev) => ({ ...prev, tab: next === "summary" ? undefined : next }),
              })
            }
          >
            <ToggleGroupItem value="summary">{m.trends_summary()}</ToggleGroupItem>
            <ToggleGroupItem value="accounts">{m.trends_accounts()}</ToggleGroupItem>
            <ToggleGroupItem value="ahead">{m.block_forecast()}</ToggleGroupItem>
          </SegmentedControl>
        )}
        {/* the forecast and the loans start from today, whatever the period */}
        {tab !== "ahead" && (
          <PageHeaderControls className="sm:ml-auto">
            {tab === "summary" && state.ledger && (
              <FilterMenu filters={filters} ledger={state.ledger} />
            )}
            <PeriodPicker
              className="max-sm:min-w-0 max-sm:flex-1"
              period={period}
              resolve={resolve}
              presets={RANGE_PRESETS}
              first={oldest}
              today={today}
              startDay={startDay}
              hotkeys
              onPeriodChange={(next) =>
                void navigate({
                  search: (prev) => ({ ...prev, ...periodToSearch(next, TRENDS_DEFAULT_PERIOD) }),
                  replace: true,
                })
              }
            />
          </PageHeaderControls>
        )}
      </PageHeader>
      {state.ledger && (
        <>
          <PageToolbar>
            <FilterChips filters={filters} ledger={state.ledger} />
            <SavedExclusions filters={filters} />
          </PageToolbar>
        </>
      )}
      {base && state.status === "ready" ? (
        <TrendsContent
          ledger={state.ledger}
          base={base}
          range={range}
          search={search}
          tab={tab}
          ahead={search.ahead ?? FORECAST_DEFAULT}
          onAheadChange={(next) =>
            void navigate({
              search: (prev) => ({ ...prev, ahead: next === FORECAST_DEFAULT ? undefined : next }),
              replace: true,
            })
          }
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
        <TrendsSkeleton />
      )}
    </Page>
  );
}

function TrendsSkeleton() {
  return (
    <div className="flex flex-col gap-10" aria-busy aria-label={m.status_loading()}>
      <Card>
        <CardContent className="flex flex-col gap-6">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-72 w-full" />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <Skeleton className="h-56 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

export const groupLabel = (group: AccountGroup): string =>
  ({
    accounts: m.accounts_group_accounts(),
    savings: m.accounts_group_savings(),
    debts: m.analytics_group_debts(),
    loans: m.accounts_group_loans(),
    reserves: m.accounts_group_reserves(),
  })[group];

function TrendsContent({
  ledger,
  base,
  range,
  search,
  tab,
  ahead,
  onAheadChange,
}: {
  ledger: Ledger;
  base: Instrument;
  range: DateRange;
  search: TransactionFilters;
  tab: TrendTab;
  ahead: ForecastAhead;
  onAheadChange: (next: ForecastAhead) => void;
}) {
  const locale = useSelector(localeAtom);
  const { visible } = useBlocks("trends");
  // the groups whose balances are hidden on this device (DESIGN.md, Hiding balances)
  const hiddenList = useSelector(hiddenGroups.atom);
  const concealed = useMemo(
    () => new Set(ACCOUNT_GROUPS.filter((g) => hiddenList.includes(g))),
    [hiddenList],
  );
  const today = isoDate(new Date());
  const startDay = ledger.user.monthStartDay;
  const now = currentMonth(startDay);
  const all = useMemo(() => [...ledger.accountsById.values()], [ledger]);
  const [offGroups, setOffGroups] = useState<ReadonlySet<AccountGroup>>(new Set());

  const markers = useReminderMarkers().data;
  const reminders = useReminders().data;
  const loansHidden = useSelector(hiddenGroups.atom, (groups) => groups.includes("loans"));
  const { from, to } = range;
  // the period's last day, today at the latest: the last month's balance is read on it
  const end = shiftDate(to, -1);
  const months = useMemo(
    () => monthsBetween(monthOf(from, startDay), monthOf(end, startDay)),
    [from, end, startDay],
  );
  const first = months[0] ?? now;
  // runway averages the last 12 complete months whatever the period, so the rates reach back to them
  const ratesFrom = [first, shiftMonth(now, -RUNWAY_MONTHS)].sort()[0] ?? first;
  const { accounts, categories, excludeAccounts, excludeCategories } = search;
  const filters = useMemo(
    () => ({ accounts, categories, excludeAccounts, excludeCategories }),
    [accounts, categories, excludeAccounts, excludeCategories],
  );
  const filtered = activeFilters(filters) > 0;
  const {
    all: everything,
    transactions,
    ctx,
  } = useAnalyticsData(ledger, base, ratesFrom, now, today, filters);

  const data = useMemo(() => {
    if (!everything || !transactions) return null;
    // the complete months runway and the forecast both average over
    const completeMonths = runwayMonths(now, firstDatedDay(everything), startDay);
    const average = cashflowByMonth(everything, completeMonths, ctx);
    const inPeriod = transactions.filter((t) => t.date >= from && t.date < to);
    // the change is counted from the evening before the first day, so a week shows that week's
    const before = shiftDate(from, -1);
    return {
      opening: netWorthByMonth(
        all,
        everything,
        [monthOf(before, startDay)],
        ctx.rates,
        before,
        startDay,
      )[0],
      worth: netWorthByMonth(all, everything, months, ctx.rates, end, startDay),
      flows: cashflowByMonth(inPeriod, months, ctx),
      history: balanceHistoryRows(all, everything, { from, to }, ctx.rates),
      completeMonths,
      runway: runwayOf(all, ledger.currency, ledger.instruments, average),
    };
  }, [everything, transactions, all, months, ctx, from, to, end, startDay, now, ledger]);

  const loans = useMemo(
    () => (everything && markers ? loanProgress(all, everything, markers, today) : []),
    [all, everything, markers, today],
  );

  const forecast = useMemo(
    () =>
      tab === "ahead" && data && everything && markers && reminders
        ? forecastOf({
            ctx,
            transactions: everything,
            markers,
            reminders,
            history: data.completeMonths,
            months: FORECAST_AHEAD[ahead],
          })
        : null,
    [tab, data, everything, markers, reminders, ctx, ahead],
  );

  if (!data) return <TrendsSkeleton />;
  const currency = ledger.currencyOf(base.id);
  const lastWorth = data.worth.at(-1);
  const change =
    lastWorth && data.opening ? subtractMoney(lastWorth.total, data.opening.total) : null;
  const income = sumMoney(
    base.id,
    data.flows.map((f) => f.income),
  );
  const kept = sumMoney(
    base.id,
    data.flows.map((f) => f.kept),
  );
  const keptShare = ratio(kept, income);
  // net worth includes every group, so it is dots while any group in it is hidden
  const hidden = data.worth.some((w) =>
    [...concealed].some((g) => (w.byGroup.get(g)?.units ?? 0) !== 0),
  );
  // runway is read from the cards and accounts and the savings, so it hides with either
  const runwayHidden = concealed.has("accounts") || concealed.has("savings");
  // the forecast reads the same balances and the loans, so it hides with any of them
  const forecastHidden = runwayHidden || concealed.has("loans");

  const cashflow = (
    <Card>
      <CardHeader>
        <CardTitle>{m.analytics_cashflow()}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          <DeltaPill tone={kept.units < 0 ? "negative" : "income"}>
            <Amount
              value={kept}
              currency={currency}
              tone={kept.units < 0 ? "negative" : "income"}
              size="label"
            />
            {keptShare !== null && (
              <span>· {m.analytics_kept_share({ share: formatPercent(keptShare, locale) })}</span>
            )}
          </DeltaPill>
        </div>
        <CashflowChart flows={data.flows} currency={currency} />
      </CardContent>
    </Card>
  );
  // Net worth, the forecast and the loans are about the whole balance, which a filter takes rows
  // out of: a filtered screen keeps to the one chart that adds up rows.
  if (filtered)
    return (
      <>
        {visible.includes("cashflow") && cashflow}
        <p className="px-6 type-label font-normal text-muted-foreground max-sm:px-4">
          {m.analytics_filtered_note()}
        </p>
      </>
    );

  return (
    <BlocksMenu page="trends" only={TAB_BLOCKS[tab]}>
      <PageBlocks
        page="trends"
        blocks={{
          networth: tab === "summary" && (
            <Card>
              <CardContent className="flex flex-col gap-6">
                <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
                  <div className="flex flex-col gap-2">
                    <div className="type-body text-muted-foreground">
                      {m.analytics_net_worth_on({
                        date: formatDate(lastWorth?.date ?? today, locale),
                      })}
                    </div>
                    {lastWorth && (
                      <div className="flex flex-wrap items-center gap-3">
                        <ValuedAmount
                          value={lastWorth.total}
                          rates={lastWorth.rates}
                          currency={currency}
                          tone={lastWorth.total.units < 0 ? "negative" : "plain"}
                          size="display"
                          hidden={hidden}
                        />
                        {change && (
                          <DeltaPill tone={change.units < 0 ? "negative" : "income"}>
                            <Amount
                              value={change}
                              currency={currency}
                              tone={change.units < 0 ? "negative" : "income"}
                              size="label"
                              hidden={hidden}
                            />
                          </DeltaPill>
                        )}
                      </div>
                    )}
                  </div>
                  {data.runway && (
                    <RunwayStat runway={data.runway} currency={currency} hidden={runwayHidden} />
                  )}
                </div>
                <NetWorthChart
                  worth={data.worth}
                  currency={currency}
                  concealed={concealed}
                  off={offGroups}
                  onToggle={(group, on) =>
                    setOffGroups((prev) => {
                      const next = new Set(prev);
                      if (on) next.delete(group);
                      else next.add(group);
                      return next;
                    })
                  }
                />
              </CardContent>
            </Card>
          ),
          cashflow: tab === "summary" && cashflow,
          forecast: tab === "ahead" && forecast && !forecastHidden && (
            <ForecastCard
              forecast={forecast}
              ahead={ahead}
              onAheadChange={onAheadChange}
              currency={currency}
            />
          ),
          balances: tab === "accounts" && (
            <BalanceHistory
              history={data.history}
              ledger={ledger}
              currency={currency}
              concealed={concealed}
            />
          ),
          loans: tab === "ahead" && (
            <LoansCard loans={loans} ledger={ledger} hidden={loansHidden} />
          ),
        }}
      />
    </BlocksMenu>
  );
}
