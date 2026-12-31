import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  IoAdd,
  IoArrowUndo,
  IoClose,
  IoFileTray,
  IoSearch,
  IoTrash,
  IoWarning,
} from "react-icons/io5";
import { cn } from "cn";
import { useMemo, useState } from "react";
import { flushSync } from "react-dom";

import { PageBack } from "#/components/page-back.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderTitle,
  PageToolbar,
} from "#/components/page.tsx";
import { PhoneMark, SettingsLink } from "#/components/phone-header.tsx";
import { PeriodPicker } from "#/components/period-picker.tsx";
import { RowsSkeleton } from "#/components/skeletons.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { ALL_FILTERS, FilterBar, FilterBarLoading, useFilters } from "#/features/filters/index.ts";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { NewTransactionButton } from "#/features/transaction-editor/index.ts";
import { TransactionSearch } from "#/features/transaction-search/index.ts";
import { useDeleteWithUndo } from "#/hooks/use-delete-with-undo.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { transactionsView } from "@aqmoney/core/lib/device-preferences.ts";
import { groupByDay } from "@aqmoney/core/lib/day-groups.ts";
import { firstDatedDay } from "@aqmoney/core/lib/ledger.ts";
import { periodFromSearch, periodToSearch, rangeDays } from "@aqmoney/core/lib/period.ts";
import type { Period } from "@aqmoney/core/lib/period.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { matchesFilters, soleAccount } from "@aqmoney/core/lib/transaction-filters.ts";
import { matchesSearch } from "@aqmoney/core/lib/transaction-query.ts";
import { useSyncNow } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import {
  useRestoreTransaction,
  useTransactions,
} from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { useMonthStartDay } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useEventExclusion } from "../../-lib/use-event-exclusion.ts";
import { EditorPane } from "./editor-pane.tsx";
import { tickRows } from "../-lib/selection.ts";
import {
  TRANSACTIONS_DEFAULT_PERIOD,
  TRANSACTIONS_PRESETS,
  transactionsRange,
} from "../-lib/view.ts";
import { BulkEditDialog } from "./bulk-edit-dialog.tsx";
import { MergeDialog } from "./merge-dialog.tsx";
import { EntryPane } from "./entry-pane.tsx";
import { HomeHead } from "./home-head.tsx";
import { PeriodFigures } from "./period-figures.tsx";
import { TransactionList } from "./transaction-list.tsx";
import { ColumnsMenu, TransactionTable } from "./transaction-table.tsx";

const route = getRouteApi("/(app)/transactions/");

/** On a phone the accounts over the list narrow it to one, so the bar has them only for several. */
const BESIDE_ACCOUNTS = ALL_FILTERS.filter((field) => field !== "accounts");

export function TransactionsPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  return (
    // the list scrolls by itself, so the header and filters stay in place
    <Page scroll={false} width={useAdvanced() ? "full" : "default"}>
      {state.status === "ready" ? (
        <Ledgered ledger={state.ledger} />
      ) : (
        <>
          <Header />
          {state.status !== "error" && (
            <PageToolbar className="max-sm:hidden">
              <FilterBarLoading fields={ALL_FILTERS} />
            </PageToolbar>
          )}
          <Card className="min-h-0 flex-1">
            {state.status === "error" ? (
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
            ) : (
              <ListSkeleton />
            )}
          </Card>
        </>
      )}
    </Page>
  );
}

/**
 * The period the URL asks for and the dates the list is cut to (`transactionsRange`). All time is
 * no cut at all, so rows dated ahead and the undated opening amounts are listed too.
 */
function usePeriod() {
  const search = route.useSearch();
  const today = useToday();
  const period = periodFromSearch(search, {
    presets: TRANSACTIONS_PRESETS,
    fallback: TRANSACTIONS_DEFAULT_PERIOD,
    today,
  });
  const transactions = useTransactions().data;
  // where the calendar starts
  const first = useMemo(() => firstDatedDay(transactions ?? []), [transactions]);
  // this month and last month open on the user's month start day
  const startDay = useMonthStartDay();
  const resolve = (of: Period) => transactionsRange(of, { today, first, startDay });
  const range = resolve(period);
  return {
    period,
    range,
    resolve,
    first,
    today,
    startDay,
    filter: period === "all" ? {} : range,
  };
}

/** The advanced view (Settings, Layout) needs the room for its form, its columns and a pane. */
function useAdvanced() {
  const view = useSelector(transactionsView.atom);
  const wide = useMediaQuery("(min-width: 1280px)");
  return view === "advanced" && wide;
}

function Header() {
  return (
    <PageHeader>
      <PhoneMark />
      <PageHeaderTitle className="max-sm:sr-only">{m.nav_transactions()}</PageHeaderTitle>
      <SettingsLink />
    </PageHeader>
  );
}

function Ledgered({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { period, range, resolve, first, today, startDay, filter } = usePeriod();
  // deleted rows are read only with `deleted=true`; no total counts them
  const all = useTransactions({
    ...filter,
    includeDeleted: search.deleted === true,
  }).data;

  const context = useMemo(
    () => ({
      currency: ledger.currency,
      rates: ledger.instruments,
      accountsById: ledger.accountsById,
    }),
    [ledger],
  );
  const excluded = useEventExclusion(ledger, search.withoutEvents);
  const shown = useMemo(
    () =>
      (all ?? []).filter(
        (t) =>
          !excluded?.(t) &&
          matchesFilters(t, search, ledger) &&
          matchesSearch(t, search.q ?? "", ledger),
      ),
    [all, search, ledger, excluded],
  );
  // On a phone this is Home (`HomeHead`), and the list of one account is that account's page.
  const phone = usePhone();
  const sole = phone
    ? ledger.accountsById.get(soleAccount(search, ledger.joined) ?? "")
    : undefined;
  // debts stand on people: the account that holds them has no page of its own
  const account = sole?.type === "debt" ? undefined : sole;
  const several =
    !account && (search.accounts?.length ?? 0) + (search.excludeAccounts?.length ?? 0);
  const filters = useFilters(phone && !several ? BESIDE_ACCOUNTS : ALL_FILTERS);
  const filtered = filters.count > 0 || !!excluded;
  // a phone's search takes the header's place while it is used
  const [searching, setSearching] = useState(false);
  const inSearch = phone && (searching || !!search.q);
  const setPeriod = (next: typeof period) =>
    void navigate({
      search: (prev) => ({ ...prev, ...periodToSearch(next, TRANSACTIONS_DEFAULT_PERIOD) }),
    });
  const advanced = useAdvanced();
  const groups = useMemo(() => groupByDay(shown, context), [shown, context]);

  // Ticked rows, for merging. Only the shown ones count, in list order, so a row that a search or
  // another period hides is never merged unseen.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const selected = useMemo(() => shown.filter((t) => ticked.has(t.id)), [shown, ticked]);
  const selection = useMemo(() => new Set(selected.map((t) => t.id)), [selected]);
  // the row last ticked or unticked, where a Shift range starts
  const [anchor, setAnchor] = useState<string | undefined>(undefined);
  const toggle = (id: string, range: boolean) => {
    setTicked(
      tickRows(
        selection,
        shown.map((t) => t.id),
        anchor,
        id,
        range,
      ),
    );
    setAnchor(id);
  };
  const clearSelection = () => {
    setTicked(new Set());
    setAnchor(undefined);
  };
  // the open transaction's Esc closes it first
  useHotkey(shortcuts.close, clearSelection, { enabled: selection.size > 0 && !search.open });
  // the rows as Merge was pressed, so the dialog keeps them while it closes
  const [merging, setMerging] = useState<ReadonlyArray<Transaction>>([]);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const restore = useRestoreTransaction();
  const deleteWithUndo = useDeleteWithUndo();
  // A selection with deleted rows offers only Restore: changing or merging a deleted row would
  // write it back still deleted.
  const deletedSelected = selected.filter((t) => t.deleted);

  const periodPicker = (
    <PeriodPicker
      title
      steps={false}
      period={period}
      resolve={resolve}
      presets={TRANSACTIONS_PRESETS}
      first={first}
      today={today}
      startDay={startDay}
      hotkeys
      onPeriodChange={setPeriod}
    />
  );
  const searchField = (
    <TransactionSearch
      value={search.q ?? ""}
      onChange={(q) =>
        void navigate({
          search: (prev) => ({ ...prev, q: q || undefined }),
          replace: true,
        })
      }
      autoFocus={searching}
      className="flex-1 sm:max-w-72"
    />
  );
  const filterBar = (
    <PageToolbar>
      <FilterBar filters={filters} ledger={ledger}>
        {phone && periodPicker}
      </FilterBar>
      {excluded && (
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            void navigate({ search: (prev) => ({ ...prev, withoutEvents: undefined }) })
          }
        >
          {m.event_show()}
          <IoClose />
        </Button>
      )}
    </PageToolbar>
  );
  const figures = period !== "all" && shown.length > 0 && (
    <PeriodFigures transactions={shown} ledger={ledger} range={rangeDays(range)} today={today} />
  );

  const empty = (
    <Empty className="flex-1">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          {search.q || filtered ? <IoSearch /> : <IoFileTray />}
        </EmptyMedia>
        <EmptyTitle>
          {search.q
            ? m.tx_empty_search_title({ query: search.q })
            : filtered
              ? m.tx_empty_filters_title()
              : period === "all"
                ? m.tx_empty_all_title()
                : m.tx_empty_period_title()}
        </EmptyTitle>
      </EmptyHeader>
      <EmptyContent className="flex-row flex-wrap justify-center gap-2">
        {search.q || filtered ? (
          <>
            {search.q && (
              <Button
                variant="secondary"
                onClick={() => void navigate({ search: (prev) => ({ ...prev, q: undefined }) })}
              >
                {m.tx_clear_search()}
              </Button>
            )}
            {filtered && (
              <Button variant="secondary" onClick={filters.clear}>
                {m.tx_filters_reset()}
              </Button>
            )}
          </>
        ) : (
          <Button
            render={
              <Link
                to="/transactions"
                search={(prev) => ({
                  ...prev,
                  open: "new",
                  copy: undefined,
                })}
              />
            }
            nativeButton={false}
          >
            <IoAdd data-icon="inline-start" />
            {m.transactions_new()}
          </Button>
        )}
        {/* A month opened from another screen, or a period left on, can hide every row of
              an account or a search: the whole history is one press away. */}
        {period !== "all" && (
          <Button
            variant="secondary"
            render={
              <Link
                to="/transactions"
                search={(prev) => ({
                  ...prev,
                  ...periodToSearch(TRANSACTIONS_DEFAULT_PERIOD, TRANSACTIONS_DEFAULT_PERIOD),
                })}
              />
            }
            nativeButton={false}
          >
            {m.tx_show_all_time()}
          </Button>
        )}
      </EmptyContent>
    </Empty>
  );

  return (
    <>
      {/* The period is the title; the search and New follow. While rows are ticked the
          selection's own controls stand in the row, so nothing under it moves. */}
      <PageHeader>
        {selection.size > 0 ? (
          // the selection's own row stands in for the search's while rows are ticked
          <div className="flex min-h-control w-full items-center gap-2">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="quiet"
                    size="icon"
                    aria-label={m.tx_clear_selection()}
                    onClick={clearSelection}
                  />
                }
              >
                <IoClose />
              </TooltipTrigger>
              <TooltipContent>{m.tx_clear_selection()}</TooltipContent>
            </Tooltip>
            <span className="type-body text-foreground" aria-live="polite">
              {m.tx_selected_count({ count: selection.size })}
            </span>
            {deletedSelected.length > 0 ? (
              <Button
                className="ml-auto"
                onClick={() => {
                  restore.mutateAsync(deletedSelected).catch(() =>
                    toast.add({
                      title: m.tx_restore_failed(),
                      description: m.editor_undone(),
                      type: "error",
                    }),
                  );
                  clearSelection();
                }}
              >
                <IoArrowUndo data-icon="inline-start" />
                {m.tx_restore()}
              </Button>
            ) : (
              <>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="destructive"
                        size="icon"
                        className="ml-auto"
                        aria-label={m.editor_delete()}
                        onClick={() => {
                          deleteWithUndo(selected);
                          clearSelection();
                        }}
                      />
                    }
                  >
                    <IoTrash />
                  </TooltipTrigger>
                  <TooltipContent>{m.editor_delete()}</TooltipContent>
                </Tooltip>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setMerging(selected);
                    setEditOpen(true);
                  }}
                >
                  {m.bulk_action()}
                </Button>
                <Button
                  disabled={selected.length < 2}
                  onClick={() => {
                    setMerging(selected);
                    setMergeOpen(true);
                  }}
                >
                  {m.merge_action()}
                </Button>
              </>
            )}
          </div>
        ) : (
          <>
            {inSearch ? (
              <h1 className="sr-only">{m.nav_transactions()}</h1>
            ) : account ? (
              <PageBack render={<Link to="/transactions" search={{}} />} />
            ) : (
              <PhoneMark />
            )}
            {phone ? (
              !inSearch && (
                <PageHeaderTitle className="sr-only">
                  {account?.title ?? m.nav_transactions()}
                </PageHeaderTitle>
              )
            ) : (
              <PageHeaderTitle>
                <span className="sr-only">{m.nav_transactions()}</span>
                {periodPicker}
              </PageHeaderTitle>
            )}
            {/* The search gives way first, so New stays on the title's row. */}
            <PageHeaderActions
              className={cn(
                "sm:shrink sm:grow sm:basis-44 sm:justify-end",
                inSearch ? "w-full" : "max-sm:gap-0",
              )}
            >
              {(!phone || inSearch) && searchField}
              {!phone ? (
                // the advanced view has the form open beside it
                advanced ? (
                  <ColumnsMenu />
                ) : (
                  <NewTransactionButton />
                )
              ) : inSearch ? (
                <Button
                  variant="ghost"
                  size="icon-header"
                  className="-mr-2.5"
                  aria-label={m.close()}
                  onClick={() => {
                    setSearching(false);
                    void navigate({
                      search: (prev) => ({ ...prev, q: undefined }),
                      replace: true,
                    });
                  }}
                >
                  <IoClose />
                </Button>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="icon-header"
                    aria-label={m.tx_search_label()}
                    onClick={() => {
                      // Mobile browsers need the field to mount and take focus within this tap.
                      flushSync(() => setSearching(true));
                    }}
                  >
                    <IoSearch />
                  </Button>
                  <SettingsLink />
                </>
              )}
            </PageHeaderActions>
          </>
        )}
      </PageHeader>
      {!phone && filterBar}
      {!phone && figures}
      <div className="flex min-h-0 flex-1 flex-col">
        {all === undefined && !phone ? (
          <ListSkeleton />
        ) : groups.length === 0 && !phone ? (
          empty
        ) : advanced ? (
          <TransactionTable groups={groups} ledger={ledger} />
        ) : (
          <TransactionList
            groups={groups}
            ledger={ledger}
            selection={selection}
            onToggle={toggle}
            // on a phone all of it scrolls away with the list
            head={
              phone && (
                <div className="flex flex-col gap-4 pb-6">
                  {!inSearch && <HomeHead account={account} ledger={ledger} />}
                  {filterBar}
                  {figures}
                </div>
              )
            }
            empty={all === undefined ? <ListSkeleton /> : empty}
          />
        )}
      </div>
      <BulkEditDialog
        ledger={ledger}
        transactions={merging}
        open={editOpen}
        onOpenChange={setEditOpen}
        onSaved={clearSelection}
      />
      <MergeDialog
        ledger={ledger}
        transactions={merging}
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        onMerged={(kept, deleted) => {
          clearSelection();
          // an open transaction that was merged away opens as the merged one
          if (search.open && deleted.includes(search.open)) {
            void navigate({ search: (prev) => ({ ...prev, open: kept }), replace: true });
          }
        }}
      />
      {search.open && !advanced && <EditorPane ledger={ledger} />}
      {/* the advanced view's form takes the editor's place, on the right */}
      {advanced && <EntryPane ledger={ledger} />}
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col gap-6 max-sm:pt-4" aria-busy aria-label={m.status_loading()}>
      {[2, 4, 3].map((rows, day) => (
        <div key={day} className="flex flex-col">
          <div className="flex h-11 items-center justify-between">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-4 w-16" />
          </div>
          <RowsSkeleton count={rows} described />
        </div>
      ))}
    </div>
  );
}
