import { IoPencil, IoWarning } from "react-icons/io5";
import { PiggyBankIcon } from "#/components/icons.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useCallback, useMemo, useRef, useState } from "react";

import { FilterPill, FilterPillTrigger } from "#/components/filter-pill.tsx";
import { LedgerError } from "#/components/ledger-error.tsx";
import { PageBack } from "#/components/page-back.tsx";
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
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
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
import { usePhone } from "#/hooks/use-phone.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { hiddenGroups, savingsSet } from "@aqmoney/core/lib/device-preferences.ts";
import { interestTagIds } from "@aqmoney/core/lib/interest.ts";
import { firstDatedDay } from "@aqmoney/core/lib/ledger.ts";
import {
  periodFromSearch,
  periodToSearch,
  RANGE_PRESETS,
  resolvePeriod,
  NET_WORTH_DEFAULT_PERIOD,
} from "@aqmoney/core/lib/period.ts";
import type { Period } from "@aqmoney/core/lib/period.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { ratesKeys, useRateTable } from "@aqmoney/core/shared/api/rates/queries.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { NewTransactionButton } from "#/features/transaction-editor/index.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import {
  savingsAccountIds,
  firstSavingsDate,
  savingsAccounts,
  savingsHeadline,
  savingsSeries,
  savingsWaterfall,
} from "../-lib/savings.ts";
import type { WaterfallKind } from "../-lib/view.ts";
import { AccountSheetBody } from "./account-sheet.tsx";
import { BucketSheetBody } from "./bucket-sheet.tsx";
import { useNetWorthBlocks } from "./net-worth.tsx";
import { SavingsSetDialog } from "./savings-set-dialog.tsx";
import { SavingsSteps } from "./savings-steps.tsx";
import { WorthHeadline } from "./worth-headline.tsx";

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
        <PageBack render={<Link to="/insights" />} />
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

  const set = useCallback(
    (patch: PageSearch) =>
      void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true }),
    [navigate],
  );

  // the page's title where there is room for both, and under its name on a phone
  const phone = usePhone();
  const periods = (
    <PeriodPicker
      title={!phone}
      period={period}
      resolve={(of) => resolvePeriod(of, { today, first })}
      first={first}
      today={today}
      presets={RANGE_PRESETS}
      hotkeys
      onPeriodChange={(next) => set(periodToSearch(next, NET_WORTH_DEFAULT_PERIOD))}
    />
  );
  const currencyMenu = currencyIds.length > 1 && (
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
  );

  return (
    <Page>
      <PageHeader>
        <PageBack render={<Link to="/insights" />} />
        <PageHeaderTitle>
          <span className="truncate sm:sr-only">{m.nav_networth()}</span>
          {!phone && periods}
        </PageHeaderTitle>
        <PageHeaderActions>
          <NewTransactionButton />
        </PageHeaderActions>
      </PageHeader>
      <PageToolbar>
        {phone && periods}
        {currencyMenu}
      </PageToolbar>
      {base ? (
        <NetWorthBody
          ledger={ledger}
          base={base}
          period={period}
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
  openBucket,
  openAccount,
  savingsIds,
  set,
}: {
  ledger: Ledger;
  base: Instrument;
  period: Period;
  openBucket: WaterfallKind | undefined;
  openAccount: string | undefined;
  /** Every account that counts as savings. */
  savingsIds: ReadonlySet<string>;
  set: (patch: PageSearch) => void;
}) {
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
  const wealth = useNetWorthBlocks({
    ledger,
    base,
    period,
    openable: savingsIds,
    onOpen: (id) => set({ open: id, bucket: undefined }),
  });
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
      accounts: savingsAccounts(series, rates.table),
    };
  }, [transactions, accounts, savingsIds, interestTags, from, to, rates.table]);

  if (!data || !wealth) {
    return <NetWorthSkeleton />;
  }

  const { headline, waterfall } = data;
  const opened = openBucket ? waterfall.buckets.find((b) => b.kind === openBucket) : undefined;

  const account = opened ? undefined : data.accounts.find((r) => r.account.id === openAccount);

  // the same staircase as net worth's, of the savings alone
  const savings = (
    <Card>
      <CardHeader>
        <CardTitle>{m.accounts_group_savings()}</CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" className="-mr-3.5" onClick={() => setEditing(true)}>
            <IoPencil data-icon="inline-start" />
            {m.savings_set_edit()}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <WorthHeadline
          total={headline.total}
          rates={headline.rates}
          change={headline.change}
          changeRatio={headline.changeRatio}
          gain="savings"
          currency={currency}
          hidden={hidden}
        />
        {/* while rates load, a note floats over the top of the plot instead of taking a row */}
        <div className="relative">
          <SavingsSteps
            input={data.input}
            whole={waterfall}
            startDay={ledger.user.monthStartDay}
            currency={currency}
            hidden={hidden}
            onOpen={(kind) => set({ bucket: kind, open: undefined })}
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
  );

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
            growth: savingsIds.size > 0 ? savings : <NoSavings onChoose={() => setEditing(true)} />,
          }}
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
    <div className="flex flex-col gap-10 max-sm:gap-8" aria-busy aria-label={m.status_loading()}>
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
