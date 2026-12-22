import { PiggyBankIcon, WarningIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useRef, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { ChartLegend, ChartLegendItem } from "#/components/charts/chart-legend.tsx";
import { money as paint } from "#/components/charts/chart-theme.ts";
import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { CustomizeBlocks, PageBlocks, useBlocks } from "#/components/page-blocks.tsx";
import { PeriodPicker } from "#/components/period-picker.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Stat, StatGroup, StatLabel, StatValue } from "#/components/stat.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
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
import { Sheet, SheetContent } from "#/components/ui/sheet.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { hiddenGroups, savingsSet } from "#/lib/device-preferences.ts";
import { formatDate } from "#/lib/format-date.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { sumMoney } from "#/lib/money.ts";
import { isoDate } from "#/lib/month.ts";
import {
  periodFromSearch,
  periodToSearch,
  RANGE_PRESETS,
  resolvePeriod,
  SAVINGS_DEFAULT_PERIOD,
  type DateRange,
  type Period,
} from "#/lib/period.ts";
import { shiftDate } from "#/lib/rates.ts";
import { ratesKeys, useRateTable } from "#/shared/api/rates/queries.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  defaultSavingsIds,
  firstSavingsDate,
  interestTagIds,
  savingsAccounts,
  savingsHeadline,
  savingsMovements,
  savingsFilters,
  savingsSeries,
  savingsWaterfall,
} from "../-lib/savings.ts";
import { GROWTH_VIEWS, type GrowthView, type WaterfallKind } from "../-lib/view.ts";
import { AccountSheetBody } from "./account-sheet.tsx";
import { BucketSheetBody } from "./bucket-sheet.tsx";
import { GrowthChart, growthParts, type GrowthSeries } from "./growth-chart.tsx";
import { Movements } from "./movements.tsx";
import { SavingsAccounts, SavingsSetDialog } from "./savings-accounts.tsx";
import { WhatChanged } from "./what-changed.tsx";

const route = getRouteApi("/(app)/savings/");
type SavingsSearch = Partial<ReturnType<typeof route.useSearch>>;

export function SavingsPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  return (
    <Page>
      {state.status === "ready" ? (
        <Savings ledger={state.ledger} />
      ) : (
        <>
          <PageHeader>
            <PageHeaderTitle>{m.nav_savings()}</PageHeaderTitle>
          </PageHeader>
          {state.status === "error" ? (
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
            <SavingsSkeleton />
          )}
        </>
      )}
    </Page>
  );
}

function Savings({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const chosen = useSelector(savingsSet.atom);
  const [editing, setEditing] = useState(false);

  const today = isoDate(new Date());
  const period = periodFromSearch(search, {
    presets: RANGE_PRESETS,
    fallback: SAVINGS_DEFAULT_PERIOD,
    today,
  });
  const view: GrowthView = search.view ?? "total";
  const accounts = useMemo(() => [...ledger.accountsById.values()], [ledger]);
  const savingsIds = useMemo(
    () =>
      chosen === null
        ? defaultSavingsIds(accounts)
        : new Set(chosen.filter((id) => ledger.accountsById.has(id))),
    [chosen, accounts, ledger],
  );
  // The display currency: the main one, or any currency the savings are held in.
  const currencyIds = useMemo(() => {
    const ids = [ledger.currency];
    for (const id of savingsIds) {
      const instrument = ledger.accountsById.get(id)?.instrument;
      if (instrument !== undefined && !ids.includes(instrument)) ids.push(instrument);
    }
    // only currencies with an instrument row can be a rate table's base
    return ids.filter((id) => ledger.instruments.has(id));
  }, [ledger, savingsIds]);
  // the calendar starts, and All opens, on the first day anything touched the set
  const transactions = useTransactions().data;
  const first = useMemo(
    () => (transactions ? firstSavingsDate(transactions, savingsIds) : null),
    [transactions, savingsIds],
  );
  const resolve = (of: Period) => resolvePeriod(of, { today, first });
  const range = resolve(period);
  const currencyId =
    currencyIds.find((id) => ledger.currencyOf(id).shortTitle === search.currency) ??
    ledger.currency;
  const currency = ledger.currencyOf(currencyId);
  const base = ledger.instruments.get(currencyId);

  const set = (patch: SavingsSearch) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });

  const header = (
    <PageHeader>
      <PageHeaderTitle>{m.nav_savings()}</PageHeaderTitle>
      <PageHeaderControls>
        <PeriodPicker
          className="max-sm:w-full"
          period={period}
          resolve={resolve}
          presets={RANGE_PRESETS}
          first={first}
          today={today}
          hotkeys
          onPeriodChange={(next) => set(periodToSearch(next, SAVINGS_DEFAULT_PERIOD))}
        />
      </PageHeaderControls>
      <CustomizeBlocks
        page="savings"
        labels={{
          growth: m.block_savings_total(),
          accounts: m.block_savings_accounts(),
          changes: m.block_changes(),
          movements: m.savings_movements(),
        }}
      />
    </PageHeader>
  );
  // The currency the totals are shown in is their unit, not the screen's period: it sits with the
  // total, in the headline.
  const currencySelect = currencyIds.length > 1 && (
    <Select
      items={currencyIds.map((id) => ({
        value: ledger.currencyOf(id).shortTitle,
        label: ledger.currencyOf(id).shortTitle,
      }))}
      value={currency.shortTitle}
      onValueChange={(code: string | null) =>
        code &&
        set({
          currency: code === ledger.currencyOf(ledger.currency).shortTitle ? undefined : code,
        })
      }
    >
      <SelectTrigger size="sm" aria-label={m.savings_currency()} className="w-24">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {currencyIds.map((id) => (
            <SelectItem key={id} value={ledger.currencyOf(id).shortTitle}>
              {ledger.currencyOf(id).shortTitle}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );

  const dialog = (
    <SavingsSetDialog
      open={editing}
      onOpenChange={setEditing}
      ledger={ledger}
      savingsIds={savingsIds}
    />
  );

  if (savingsIds.size === 0)
    return (
      <>
        {header}
        <Card>
          <CardContent>
            <Empty className="py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <PiggyBankIcon />
                </EmptyMedia>
                <EmptyTitle>{m.savings_empty_title()}</EmptyTitle>
                <EmptyDescription>{m.savings_empty_description()}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={() => setEditing(true)}>{m.savings_set_choose()}</Button>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
        {dialog}
      </>
    );

  if (!base)
    return (
      <>
        {header}
        <SavingsSkeleton />
      </>
    );

  return (
    <SavingsBody
      ledger={ledger}
      base={base}
      period={range}
      view={view}
      openBucket={search.bucket}
      openAccount={search.open}
      savingsIds={savingsIds}
      accounts={accounts}
      header={header}
      currencySelect={currencySelect}
      dialog={dialog}
      onEdit={() => setEditing(true)}
      set={set}
    />
  );
}

/** The screen once the display currency is known: rates, the numbers and the five blocks. */
function SavingsBody({
  ledger,
  base,
  period,
  view,
  openBucket,
  openAccount,
  savingsIds,
  accounts,
  header,
  currencySelect,
  dialog,
  onEdit,
  set,
}: {
  ledger: Ledger;
  base: Instrument;
  period: DateRange;
  view: GrowthView;
  openBucket: WaterfallKind | undefined;
  openAccount: string | undefined;
  savingsIds: ReadonlySet<string>;
  accounts: readonly Account[];
  header: React.ReactNode;
  /** The display currency's select, when the savings are held in more than one. */
  currencySelect: React.ReactNode;
  dialog: React.ReactNode;
  onEdit: () => void;
  set: (patch: SavingsSearch) => void;
}) {
  const locale = useSelector(localeAtom);
  const { custom } = useBlocks("savings");
  const hidden = useSelector(hiddenGroups.atom, (groups) => groups.includes("savings"));
  const queryClient = useQueryClient();
  const sheet = useRef<HTMLDivElement>(null);
  const transactions = useTransactions().data;
  const interestTags = useMemo(() => interestTagIds(ledger.tags), [ledger]);
  const currencyId = base.id;
  const currency = ledger.currencyOf(currencyId);
  const today = isoDate(new Date());
  const { from, to } = period;
  // the opening balance is the day before `from`, the closing one the day before `to`
  const rates = useRateTable({
    ledger,
    base,
    first: shiftDate(from, -1),
    last: shiftDate(to, -1),
    today,
  });

  const data = useMemo(() => {
    if (!transactions) return null;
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
    if (!data) return {};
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
    const all: GrowthSeries[] = [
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
      if (on) next.delete(key);
      else next.add(key);
      return next;
    });

  if (!data)
    return (
      <>
        {header}
        <SavingsSkeleton />
      </>
    );

  const { headline, waterfall } = data;
  const bucket = (kind: WaterfallKind) =>
    waterfall.buckets.find((b) => b.kind === kind)?.value ?? { units: 0, instrument: currencyId };
  const netContributions = sumMoney(currencyId, [bucket("contributions"), bucket("withdrawals")]);
  const interest = bucket("interest");
  const exchange = bucket("exchange-rate");
  const opened = openBucket ? waterfall.buckets.find((b) => b.kind === openBucket) : undefined;

  const account = opened ? undefined : data.accounts.find((r) => r.account.id === openAccount);

  const blocks = {
    growth: (
      <Card>
        <CardContent className="@container flex flex-col gap-6">
          {/* the stats sit beside the total when there is room, under it when there is not */}
          <div className="grid items-start gap-x-10 gap-y-6 @4xl:grid-cols-[auto_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-3 type-body text-muted-foreground">
                {m.savings_total_on({ date: formatDate(waterfall.closing.date, locale) })}
                {currencySelect}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <ValuedAmount
                  value={headline.total}
                  rates={headline.rates}
                  currency={currency}
                  size="display"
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
            </div>
            <StatGroup layout="rows" className="min-w-0 sm:grid-cols-3 @4xl:ml-auto @4xl:max-w-2xl">
              <Stat>
                <StatLabel>{m.savings_net_contributions()}</StatLabel>
                <StatValue>
                  <Amount
                    value={netContributions}
                    currency={currency}
                    tone={hidden || netContributions.units < 0 ? "plain" : "transfer"}
                    signed
                    size="title"
                    hidden={hidden}
                  />
                </StatValue>
              </Stat>
              <Stat>
                <StatLabel>{m.savings_bucket_interest()}</StatLabel>
                <StatValue>
                  <Amount
                    value={interest}
                    currency={currency}
                    tone="income"
                    size="title"
                    hidden={hidden}
                  />
                </StatValue>
              </Stat>
              <Stat>
                <StatLabel>{m.savings_exchange_rates()}</StatLabel>
                <StatValue>
                  <Amount
                    value={exchange}
                    currency={currency}
                    tone="plain"
                    signed
                    size="title"
                    hidden={hidden}
                  />
                </StatValue>
              </Stat>
            </StatGroup>
          </div>

          {/* The split keeps one place and size whatever the legend holds: at the row's end from
              `sm`, a full row above it on a phone. The legend is one line that scrolls, so neither
              a view nor a chip moves the plot. */}
          <div className="flex items-center gap-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
            <ChartLegend aria-label={m.chart_legend()} className="flex-1">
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
            <SegmentedControl
              aria-label={m.savings_split()}
              className="shrink-0 max-sm:order-first max-sm:w-full"
              values={GROWTH_VIEWS}
              value={view}
              onValueChange={(next) => set({ view: next === "total" ? undefined : next })}
            >
              <ToggleGroupItem value="total">{m.savings_view_total()}</ToggleGroupItem>
              <ToggleGroupItem value="account">{m.savings_view_account()}</ToggleGroupItem>
              <ToggleGroupItem value="currency">{m.savings_view_currency()}</ToggleGroupItem>
            </SegmentedControl>
          </div>

          {view !== "currency" && data.series.accounts.some((account) => account.archive) && (
            <div className="self-start">
              <ArchivedToggle open={showArchived} onChange={setShowArchived} />
            </div>
          )}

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
        onEdit={onEdit}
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
        ledger={ledger}
        currency={currencyId}
        hidden={hidden}
        beside={!custom}
      />
    ),
  };

  return (
    <>
      {header}
      {!rates.pending && rates.failed && (
        <Alert>
          <WarningIcon />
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

      {custom ? (
        <PageBlocks page="savings" blocks={blocks} />
      ) : (
        <>
          {blocks.growth}
          {/* one row, one height: Movements fits the two cards beside it and scrolls inside it */}
          <div className="grid gap-3 max-sm:gap-2 xl:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-3 max-sm:gap-2">
              {blocks.accounts}
              {blocks.changes}
            </div>
            {blocks.movements}
          </div>
        </>
      )}
      {dialog}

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

function SavingsSkeleton() {
  return (
    <div className="flex flex-col gap-3 max-sm:gap-2" aria-busy aria-label={m.status_loading()}>
      <Card>
        <CardContent className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-10 w-64" />
          </div>
          <Skeleton className="h-72 w-full" />
        </CardContent>
      </Card>
      <div className="grid gap-3 max-sm:gap-2 xl:grid-cols-2">
        {[0, 1].map((card) => (
          <Card key={card}>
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
        ))}
      </div>
    </div>
  );
}
