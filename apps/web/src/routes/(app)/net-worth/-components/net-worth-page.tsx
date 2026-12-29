import { IoWarning } from "react-icons/io5";
import { PiggyBankIcon } from "#/components/icons.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useRef, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { ChartLegend, ChartLegendItem } from "#/components/charts/chart-legend.tsx";
import { money as paint } from "#/components/charts/chart-theme.ts";
import { FilterPill, FilterPillTrigger } from "#/components/filter-pill.tsx";
import { LedgerError } from "#/components/ledger-error.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderTitle,
  PageToolbar,
} from "#/components/page.tsx";
import { BlocksMenu, PageBlocks } from "#/components/page-blocks.tsx";
import { PeriodPicker } from "#/components/period-picker.tsx";
import { BarsSkeleton, RowsSkeleton } from "#/components/skeletons.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Sheet, SheetContent } from "#/components/ui/sheet.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { useLedger } from "#/hooks/use-ledger.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useToday } from "#/hooks/use-today.ts";
import { hiddenGroups, savingsSet } from "#/lib/device-preferences.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { firstDatedDay } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import {
  periodFromSearch,
  periodToSearch,
  RANGE_PRESETS,
  resolvePeriod,
  NET_WORTH_DEFAULT_PERIOD,
} from "#/lib/period.ts";
import type { Period } from "#/lib/period.ts";
import { shiftDate } from "#/lib/rates.ts";
import { ratesKeys, useRateTable } from "#/shared/api/rates/queries.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { NewTransactionButton } from "#/features/transaction-editor/index.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  savingsAccountIds,
  firstSavingsDate,
  interestTagIds,
  savingsAccounts,
  savingsHeadline,
  savingsMovements,
  savingsFilters,
  savingsSeries,
  savingsWaterfall,
} from "../-lib/savings.ts";
import type { GrowthView, WaterfallKind } from "../-lib/view.ts";
import { AccountSheetBody } from "./account-sheet.tsx";
import { BucketSheetBody } from "./bucket-sheet.tsx";
import { GrowthChart, growthParts } from "./growth-chart.tsx";
import type { GrowthSeries } from "./growth-chart.tsx";
import { Movements } from "./movements.tsx";
import { useNetWorthBlocks } from "./net-worth.tsx";
import { SavingsAccounts, SavingsSetDialog } from "./savings-accounts.tsx";
import { WhatChanged } from "./what-changed.tsx";

const route = getRouteApi("/(app)/net-worth/");
type PageSearch = Partial<ReturnType<typeof route.useSearch>>;

export function NetWorthPage() {
  const state = useLedger();
  if (state.status === "ready") {
    return <NetWorth ledger={state.ledger} />;
  }
  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{m.nav_networth()}</PageHeaderTitle>
        <PageHeaderActions>
          <NewTransactionButton />
        </PageHeaderActions>
      </PageHeader>
      {state.status === "error" ? <LedgerError code={state.error.code} /> : <NetWorthSkeleton />}
    </Page>
  );
}

function NetWorth({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const chosen = useSelector(savingsSet.atom);
  const today = useToday();
  const period = periodFromSearch(search, {
    presets: RANGE_PRESETS,
    fallback: NET_WORTH_DEFAULT_PERIOD,
    today,
  });
  const savingsIds = useMemo(
    () => savingsAccountIds([...ledger.accountsById.values()], chosen),
    [chosen, ledger],
  );
  // the calendar starts, and All opens, on the first day anything happened
  const transactions = useTransactions().data;
  const first = useMemo(() => firstDatedDay(transactions ?? []), [transactions]);

  // The page's currency: the main one, or any the savings are held in.
  const currencyIds = useMemo(() => {
    const ids = [ledger.currency];
    for (const id of savingsIds) {
      const instrument = ledger.accountsById.get(id)?.instrument;
      if (instrument !== undefined && !ids.includes(instrument)) {
        ids.push(instrument);
      }
    }
    // only currencies with an instrument row can be a rate table's base
    return ids.filter((id) => ledger.instruments.has(id));
  }, [ledger, savingsIds]);
  const code = (id: number) => ledger.currencyOf(id).shortTitle;
  const currencyId = currencyIds.find((id) => code(id) === search.currency) ?? ledger.currency;
  const base = ledger.instruments.get(currencyId);

  const set = (patch: PageSearch) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>
          <span className="sr-only">{m.nav_networth()}</span>
          <PeriodPicker
            title
            period={period}
            resolve={(of) => resolvePeriod(of, { today, first })}
            first={first}
            today={today}
            presets={RANGE_PRESETS}
            hotkeys
            onPeriodChange={(next) => set(periodToSearch(next, NET_WORTH_DEFAULT_PERIOD))}
          />
        </PageHeaderTitle>
        <PageHeaderActions>
          <NewTransactionButton />
        </PageHeaderActions>
      </PageHeader>
      {currencyIds.length > 1 && (
        <PageToolbar>
          <DropdownMenu>
            <FilterPill>
              <DropdownMenuTrigger
                render={<FilterPillTrigger />}
                aria-label={`${m.savings_currency()}: ${code(currencyId)}`}
              >
                {code(currencyId)}
              </DropdownMenuTrigger>
            </FilterPill>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup
                value={code(currencyId)}
                onValueChange={(next: string) =>
                  set({ currency: next === code(ledger.currency) ? undefined : next })
                }
              >
                {currencyIds.map((id) => (
                  <DropdownMenuRadioItem key={id} value={code(id)} closeOnClick>
                    {code(id)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </PageToolbar>
      )}
      {base ? (
        <NetWorthBody
          ledger={ledger}
          base={base}
          period={period}
          view={search.view ?? "total"}
          openBucket={search.bucket}
          openAccount={search.open}
          savingsIds={savingsIds}
          set={set}
        />
      ) : (
        <NetWorthSkeleton />
      )}
    </Page>
  );
}

/** The screen once its currency is known: rates, the numbers and the blocks. */
function NetWorthBody({
  ledger,
  base,
  period,
  view,
  openBucket,
  openAccount,
  savingsIds,
  set,
}: {
  ledger: Ledger;
  base: Instrument;
  period: Period;
  view: GrowthView;
  openBucket: WaterfallKind | undefined;
  openAccount: string | undefined;
  savingsIds: ReadonlySet<string>;
  set: (patch: PageSearch) => void;
}) {
  const locale = useSelector(localeAtom);
  const hidden = useSelector(hiddenGroups.atom, (groups) => groups.includes("savings"));
  const queryClient = useQueryClient();
  const sheet = useRef<HTMLDivElement>(null);
  const transactions = useTransactions().data;
  const interestTags = useMemo(() => interestTagIds(ledger.tags), [ledger]);
  const currencyId = base.id;
  const currency = ledger.currencyOf(currencyId);
  const today = useToday();
  const accounts = useMemo(() => [...ledger.accountsById.values()], [ledger]);
  const [editing, setEditing] = useState(false);
  const wealth = useNetWorthBlocks({ ledger, base, period });
  // All starts on the first day anything touched the savings
  const first = useMemo(
    () => (transactions ? firstSavingsDate(transactions, savingsIds) : null),
    [transactions, savingsIds],
  );
  const { from, to } = resolvePeriod(period, { today, first });
  // the opening balance is the day before `from`, the closing one the day before `to`
  const rates = useRateTable({
    ledger,
    base,
    first: shiftDate(from, -1),
    last: shiftDate(to, -1),
    today,
  });

  const data = useMemo(() => {
    if (!transactions) {
      return null;
    }
    const input = {
      accounts,
      transactions,
      savingsIds,
      interestTags,
      period: { from, to },
      rates: rates.table,
    };
    const series = savingsSeries(input);
    return {
      input,
      series,
      headline: savingsHeadline(series),
      waterfall: savingsWaterfall(input),
      movements: savingsMovements(input),
      accounts: savingsAccounts(series, rates.table),
    };
  }, [transactions, accounts, savingsIds, interestTags, from, to, rates.table]);

  const movementsFilters = useMemo(() => {
    if (!data) {
      return {};
    }
    const ids = new Set(data.movements.map((mv) => mv.id));
    const moved = data.input.transactions.filter((t) => ids.has(t.id));
    return savingsFilters("transfer", moved, savingsIds, ledger);
  }, [data, savingsIds, ledger]);

  const [showArchived, setShowArchived] = useState(false);
  const archivedLabel = m.accounts_archived();
  const parts = useMemo(
    () =>
      data ? growthParts(data.series, view, ledger.currencyOf, showArchived, archivedLabel) : [],
    [data, view, ledger, showArchived, archivedLabel],
  );
  // every series starts shown; the legend hides them by key
  const [off, setOff] = useState<ReadonlySet<GrowthSeries>>(new Set());
  const shown = useMemo(() => {
    const all: Array<GrowthSeries> = [
      "value",
      "contributed",
      "growth",
      ...parts.map((p) => `part:${p.id}` as const),
    ];
    return new Set(all.filter((s) => !off.has(s)));
  }, [parts, off]);
  const toggle = (key: GrowthSeries, on: boolean) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (on) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });

  if (!data || !wealth) {
    return <NetWorthSkeleton />;
  }

  const { headline, waterfall } = data;
  const opened = openBucket ? waterfall.buckets.find((b) => b.kind === openBucket) : undefined;

  const account = opened ? undefined : data.accounts.find((r) => r.account.id === openAccount);

  const views = [
    { value: "total", label: m.savings_view_total() },
    { value: "account", label: m.savings_view_account() },
    { value: "currency", label: m.savings_view_currency() },
  ] satisfies Array<{ value: GrowthView; label: string }>;

  const savings = {
    growth: (
      <Card>
        <CardHeader>
          <CardTitle>{m.accounts_group_savings()}</CardTitle>
        </CardHeader>
        <CardContent className="@container flex flex-col gap-4">
          <div className="flex min-h-7 flex-wrap items-center gap-3">
            <ValuedAmount
              value={headline.total}
              rates={headline.rates}
              currency={currency}
              size="headline"
              hidden={hidden}
            />
            <DeltaPill
              tone={hidden ? "neutral" : headline.change.units < 0 ? "negative" : "savings"}
            >
              <Amount
                value={headline.change}
                currency={currency}
                tone={hidden ? "plain" : headline.change.units < 0 ? "negative" : "savings"}
                size="label"
                signed
                hidden={hidden}
              />
              {!hidden && headline.changeRatio !== null && (
                <span>· {formatPercent(headline.changeRatio, locale)}</span>
              )}
            </DeltaPill>
          </div>

          {/* The legend is one line that scrolls, so neither a view nor a chip moves the plot. */}
          <div className="flex items-center gap-3">
            <ChartLegend aria-label={m.chart_legend()} className="min-w-0 flex-1">
              <ChartLegendItem
                color={paint.savings}
                pressed={shown.has("value")}
                onPressedChange={(on) => toggle("value", on)}
              >
                {m.savings_value()}
              </ChartLegendItem>
              <ChartLegendItem
                color={paint.muted}
                shape="dashed"
                pressed={shown.has("contributed")}
                onPressedChange={(on) => toggle("contributed", on)}
              >
                {m.savings_contributed()}
              </ChartLegendItem>
              {view === "total" ? (
                <ChartLegendItem
                  color={paint.savings}
                  shape="block"
                  pressed={shown.has("growth")}
                  onPressedChange={(on) => toggle("growth", on)}
                >
                  {m.savings_growth()}
                </ChartLegendItem>
              ) : (
                parts.map((p) => (
                  <ChartLegendItem
                    key={p.id}
                    color={p.color}
                    shape="block"
                    pressed={shown.has(`part:${p.id}`)}
                    onPressedChange={(on) => toggle(`part:${p.id}`, on)}
                  >
                    {p.label}
                  </ChartLegendItem>
                ))
              )}
            </ChartLegend>
            {view === "account" && data.series.accounts.some((a) => a.archive) && (
              <ArchivedToggle open={showArchived} onChange={setShowArchived} />
            )}
            <Select
              items={views}
              value={view}
              onValueChange={(next: GrowthView | null) =>
                next && set({ view: next === "total" ? undefined : next })
              }
            >
              <SelectTrigger
                variant="quiet"
                size="sm"
                aria-label={m.savings_split()}
                className="-mr-3 shrink-0"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} align="end">
                <SelectGroup>
                  {views.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          {/* while rates load, a note floats over the top of the plot instead of taking a row */}
          <div className="relative">
            <GrowthChart
              series={data.series}
              view={view}
              parts={parts}
              showArchived={showArchived}
              shown={shown}
              currency={currency}
              hidden={hidden}
            />
            {rates.pending && (
              <span className="absolute top-0 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-surface-raised px-3 py-1 type-label font-normal text-muted-foreground">
                <Spinner className="size-3.5" />
                {m.rates_loading()}
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    ),
    accounts: (
      <SavingsAccounts
        rows={data.accounts}
        opened={account?.account.id}
        ledger={ledger}
        hidden={hidden}
        onEdit={() => setEditing(true)}
      />
    ),
    changes: (
      <WhatChanged
        waterfall={waterfall}
        currency={currency}
        hidden={hidden}
        onOpen={(kind) => set({ bucket: kind, open: undefined })}
      />
    ),
    movements: (
      <Movements
        movements={data.movements}
        filters={movementsFilters}
        days={{ from, to: shiftDate(to, -1) }}
        beside={data.accounts.filter((row) => !row.account.archive).length}
        ledger={ledger}
        currency={currencyId}
        hidden={hidden}
      />
    ),
  };

  return (
    <>
      {!rates.pending && rates.failed && (
        <Alert>
          <IoWarning />
          <AlertTitle>{m.rates_missing_title()}</AlertTitle>
          <AlertDescription>{m.rates_missing_description()}</AlertDescription>
          <AlertAction>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void queryClient.refetchQueries({ queryKey: ratesKeys.all })}
            >
              {m.sync_retry()}
            </Button>
          </AlertAction>
        </Alert>
      )}

      <BlocksMenu page="networth">
        <PageBlocks
          page="networth"
          blocks={{
            ...wealth,
            ...(savingsIds.size > 0
              ? savings
              : { growth: <NoSavings onChoose={() => setEditing(true)} /> }),
          }}
          pairs={[["accounts", "movements"]]}
        />
      </BlocksMenu>
      <SavingsSetDialog
        open={editing}
        onOpenChange={setEditing}
        ledger={ledger}
        savingsIds={savingsIds}
      />

      <Sheet
        open={opened !== undefined || account !== undefined}
        onOpenChange={(open) => !open && set({ bucket: undefined, open: undefined })}
      >
        <SheetContent
          ref={sheet}
          // not the first thing in it: focus on its chart would open a tooltip over the figures
          initialFocus={sheet}
          className="flex flex-col gap-0 data-[side=right]:w-pane data-[side=right]:max-w-full"
        >
          {opened && (
            <BucketSheetBody
              bucket={opened}
              input={data.input}
              ledger={ledger}
              currency={currency}
              hidden={hidden}
            />
          )}
          {account && (
            <AccountSheetBody
              key={account.account.id}
              row={account}
              input={data.input}
              ledger={ledger}
              currency={currency}
              hidden={hidden}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

/** No account counts as savings yet: what they are, and the way to pick them. */
function NoSavings({ onChoose }: { onChoose: () => void }) {
  return (
    <Card>
      <CardContent>
        <Empty className="py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PiggyBankIcon />
            </EmptyMedia>
            <EmptyTitle>{m.savings_empty_title()}</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={onChoose}>{m.savings_set_choose()}</Button>
          </EmptyContent>
        </Empty>
      </CardContent>
    </Card>
  );
}

function NetWorthSkeleton() {
  return (
    <div className="flex flex-col gap-10" aria-busy aria-label={m.status_loading()}>
      <Card>
        <CardContent className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-10 w-64" />
          </div>
          <BarsSkeleton className="h-72" />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <RowsSkeleton count={5} />
        </CardContent>
      </Card>
    </div>
  );
}
