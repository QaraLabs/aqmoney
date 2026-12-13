import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  ArrowCounterClockwiseIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TrashIcon,
  TrayIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useMemo, useState } from "react";

import { ScrollRow } from "#/components/scroll-row.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderTitle,
  PageToolbar,
} from "#/components/page.tsx";
import { PeriodPicker } from "#/components/period-picker.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { ALL_FILTERS, FilterChips, FilterMenu, useFilters } from "#/features/filters/index.ts";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { TransactionSearch } from "#/features/transaction-search/index.ts";
import { useDeleteWithUndo } from "#/hooks/use-delete-with-undo.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { transactionsView } from "#/lib/device-preferences.ts";
import { groupByDay } from "#/lib/day-groups.ts";
import { firstDatedDay } from "#/lib/ledger.ts";
import { isoDate } from "#/lib/month.ts";
import { periodFromSearch, periodToSearch, type Period } from "#/lib/period.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { matchesFilters } from "#/lib/transaction-filters.ts";
import { matchesSearch } from "#/lib/transaction-query.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import {
  useRestoreTransaction,
  useTransactions,
  type Transaction,
} from "#/shared/api/zenmoney/transactions.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";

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
import { TransactionList } from "./transaction-list.tsx";
import { ColumnsMenu, TransactionTable } from "./transaction-table.tsx";

const route = getRouteApi("/(app)/transactions/");

export function TransactionsPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  return (
    // the list scrolls inside its card, so the header and filters stay in place
    <Page scroll={false}>
      {state.status === "ready" ? (
        <Ledgered ledger={state.ledger} />
      ) : (
        <>
          <Header />
          <Card className="min-h-0 flex-1 px-3">
            {state.status === "error" ? (
              <Alert variant="destructive" className="mx-3 w-auto">
                <WarningIcon />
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
  const today = isoDate(new Date());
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

/** The advanced view (Settings, Experiments) needs the room for its form, its columns and a pane. */
function useAdvanced() {
  const view = useSelector(transactionsView.atom);
  const wide = useMediaQuery("(min-width: 1280px)");
  return view === "advanced" && wide;
}

/** The title, then New at the end. On a phone the shell floats New. */
function Header() {
  const advanced = useAdvanced();
  return (
    <PageHeader>
      <PageHeaderTitle>{m.nav_transactions()}</PageHeaderTitle>
      {/* the advanced view's form is always open */}
      <PageHeaderActions>{!advanced && <NewTransaction />}</PageHeaderActions>
    </PageHeader>
  );
}

/**
 * New transaction, a link so it opens in a new tab too; it ends the search's row. Not on a phone,
 * where the shell floats it over every screen.
 */
function NewTransaction() {
  const caps = useShortcutCaps();
  return (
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
      className="shrink-0 max-sm:hidden"
    >
      <PlusIcon data-icon="inline-start" />
      {m.tx_new_short()}
      <ShortcutKeys keys={caps(shortcuts.newTransaction)} />
    </Button>
  );
}

function Ledgered({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { period, resolve, first, today, startDay, filter } = usePeriod();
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
  const shown = useMemo(
    () =>
      (all ?? []).filter(
        (t) => matchesFilters(t, search, ledger) && matchesSearch(t, search.q ?? "", ledger),
      ),
    [all, search, ledger],
  );
  const filters = useFilters(ALL_FILTERS);
  const filtered = filters.count > 0;
  const setPeriod = (next: typeof period) =>
    void navigate({
      search: (prev) => ({ ...prev, ...periodToSearch(next, TRANSACTIONS_DEFAULT_PERIOD) }),
    });
  const advanced = useAdvanced();
  const phone = !useMediaQuery("(min-width: 640px)");
  // The list's period, in the toolbar as every screen has its period in the header: all time
  // unless the reader narrows it.
  const periodPicker = (
    <PeriodPicker
      period={period}
      resolve={resolve}
      presets={TRANSACTIONS_PRESETS}
      first={first}
      today={today}
      startDay={startDay}
      hotkeys
      onPeriodChange={setPeriod}
      className="max-sm:w-full"
    />
  );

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
  const [merging, setMerging] = useState<readonly Transaction[]>([]);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const restore = useRestoreTransaction();
  const deleteWithUndo = useDeleteWithUndo();
  // A selection with deleted rows offers only Restore: changing or merging a deleted row would
  // write it back still deleted.
  const deletedSelected = selected.filter((t) => t.deleted);

  return (
    <>
      <Header />
      {/* The panes open beside the toolbar and the list, under the header, so opening one never
          moves the title's row. */}
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-3 max-sm:gap-2">
          {/* The search, Filter and the period on one line that does not wrap, on a phone too: a line
            that does not fit scrolls sideways, so a pane opening beside the list never moves it. The
            filters that are on take a row of their own under it. */}
          <PageToolbar className="flex-col flex-nowrap items-stretch">
            {selection.size > 0 ? (
              // the selection's own row stands in for the search's while rows are ticked
              <div className="flex items-center gap-2">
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
                    <XIcon />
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
                    <ArrowCounterClockwiseIcon data-icon="inline-start" />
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
                        <TrashIcon />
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
              <ScrollRow wrap={false}>
                <TransactionSearch
                  value={search.q ?? ""}
                  onChange={(q) =>
                    void navigate({
                      search: (prev) => ({ ...prev, q: q || undefined }),
                      replace: true,
                    })
                  }
                  className="min-w-0 flex-1 sm:min-w-48"
                />
                <FilterMenu filters={filters} ledger={ledger} />
                {!phone && periodPicker}
                {advanced && (
                  <div className="ml-auto flex shrink-0 items-center gap-2">
                    <ColumnsMenu />
                  </div>
                )}
              </ScrollRow>
            )}
            {/* a phone's row has no room for the period beside the search: it takes its own */}
            {phone && periodPicker}
            <FilterChips filters={filters} ledger={ledger} />
          </PageToolbar>
          <Card className="min-h-0 flex-1 gap-0 py-0">
            {all === undefined ? (
              <div className="p-3">
                <ListSkeleton />
              </div>
            ) : groups.length === 0 ? (
              <Empty className="flex-1">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    {search.q || filtered ? <MagnifyingGlassIcon /> : <TrayIcon />}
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
                  {(search.q || filtered || period !== "all") && (
                    <EmptyDescription>
                      {search.q
                        ? m.tx_empty_search_description()
                        : filtered
                          ? m.tx_empty_filters_description()
                          : m.tx_empty_period_description()}
                    </EmptyDescription>
                  )}
                </EmptyHeader>
                <EmptyContent className="flex-row flex-wrap justify-center gap-2">
                  {search.q || filtered ? (
                    <>
                      {search.q && (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            void navigate({ search: (prev) => ({ ...prev, q: undefined }) })
                          }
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
                      <PlusIcon data-icon="inline-start" />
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
                            ...periodToSearch(
                              TRANSACTIONS_DEFAULT_PERIOD,
                              TRANSACTIONS_DEFAULT_PERIOD,
                            ),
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
            ) : advanced ? (
              <TransactionTable groups={groups} ledger={ledger} />
            ) : (
              <TransactionList
                groups={groups}
                ledger={ledger}
                selection={selection}
                onToggle={toggle}
              />
            )}
          </Card>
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
      </div>
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="flex flex-col" aria-busy aria-label={m.status_loading()}>
      {[0, 1].map((group) => (
        <div key={group} className="flex flex-col">
          <div className="flex h-11 items-center px-3">
            <Skeleton className="h-4 w-36" />
          </div>
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex h-row items-center gap-4 px-3">
              <Skeleton className="size-chip rounded-full" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3.5 w-1/4" />
              </div>
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
