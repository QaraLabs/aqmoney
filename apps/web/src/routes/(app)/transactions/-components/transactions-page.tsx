import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  ArrowCounterClockwiseIcon,
  CalendarCheckIcon,
  CalendarDotsIcon,
  CalendarXIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ListBulletsIcon,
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
import { Tabs, TabsList, TabsTrigger } from "#/components/ui/tabs.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useDeleteWithUndo } from "#/hooks/use-delete-with-undo.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { transactionsView } from "#/lib/device-preferences.ts";
import { groupByDay } from "#/lib/day-groups.ts";
import { firstDatedDay } from "#/lib/ledger.ts";
import { isoDate } from "#/lib/month.ts";
import { periodFromSearch, periodToSearch, type Period } from "#/lib/period.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import {
  activeFilters,
  matchesFilters,
  NO_FILTERS,
  type TransactionFilters,
} from "#/lib/transaction-filters.ts";
import { matchesSearch } from "#/lib/transaction-query.ts";
import { useReminderMarkers, type ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import {
  useRestoreTransaction,
  useTransactions,
  type Transaction,
} from "#/shared/api/zenmoney/transactions.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";

import { EditorPane } from "./editor-pane.tsx";
import { FilterMenu } from "./filter-menu.tsx";
import { FilteredSearch } from "./filtered-search.tsx";
import { groupWithPlanned, plannedIn, type PlannedTab } from "../-lib/planned.ts";
import { transactionOf } from "#/lib/schedule.ts";
import { tickRows } from "../-lib/selection.ts";
import {
  TRANSACTIONS_DEFAULT_PERIOD,
  TRANSACTIONS_PRESETS,
  transactionsRange,
} from "../-lib/view.ts";
import { BulkEditDialog } from "./bulk-edit-dialog.tsx";
import { LinkPlanDialog } from "./link-plan-dialog.tsx";
import { MergeDialog } from "./merge-dialog.tsx";
import { PlanEditor } from "./plan-editor.tsx";
import { EntryPane } from "./entry-pane.tsx";
import { SummaryPane } from "./summary-pane.tsx";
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
          <Header missed={0} />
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

/**
 * The title with what the list shows (History, Upcoming, Missed) beside it, as Breakdown keeps its
 * Expenses and Income switch, then New at the end. On a phone the tabs are their icons, so the
 * title's row holds them, and the shell floats New.
 */
function Header({ missed }: { missed: number }) {
  const advanced = useAdvanced();
  return (
    <PageHeader>
      {/* the tabs follow the title, so the title does not push them to the end */}
      <PageHeaderTitle className="mr-0">{m.nav_transactions()}</PageHeaderTitle>
      {/* the advanced view's table lists what was recorded only, and its form is always open */}
      {!advanced && <PlannedTabs missed={missed} />}
      <PageHeaderActions className="ml-auto">{!advanced && <NewTransaction />}</PageHeaderActions>
    </PageHeader>
  );
}

const TABS: { value: PlannedTab | "list"; label: () => string; icon: typeof ListBulletsIcon }[] = [
  { value: "list", label: m.tx_tab_list, icon: ListBulletsIcon },
  { value: "upcoming", label: m.tx_tab_upcoming, icon: CalendarDotsIcon },
  { value: "missed", label: m.tx_tab_missed, icon: CalendarXIcon },
];

/**
 * The list of what happened (with what came due), or the planned operations alone: those to come,
 * or those missed, which Missed counts.
 */
function PlannedTabs({ missed }: { missed: number }) {
  const { planned } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <Tabs
      value={planned ?? "list"}
      onValueChange={(next: PlannedTab | "list") =>
        void navigate({
          // the Summary sums recorded rows, which the planned tabs do not list
          search: (prev) => ({
            ...prev,
            planned: next === "list" ? undefined : next,
            summary: next === "list" ? prev.summary : undefined,
          }),
        })
      }
    >
      <TabsList aria-label={m.tx_tabs()}>
        {TABS.map(({ value, label, icon: Icon }) => (
          <TabsTrigger key={value} value={value} aria-label={label()}>
            <Icon data-icon="inline-start" />
            {/* a phone keeps the title's row: the icon says it */}
            <span className="max-sm:hidden">{label()}</span>
            {value === "missed" && missed > 0 && <span className="tabular-nums">{missed}</span>}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

/** The Summary pane's switch, beside New: pressed while the pane is open. */
function SummaryToggle() {
  const { summary } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Toggle
            variant="outline"
            size="icon"
            pressed={summary === true}
            onPressedChange={(pressed) =>
              void navigate({
                // the summary takes the pane, so it closes an open transaction
                search: (prev) => ({
                  ...prev,
                  summary: pressed || undefined,
                  open: pressed ? undefined : prev.open,
                  copy: pressed ? undefined : prev.copy,
                }),
              })
            }
            aria-label={m.tx_summary()}
            className="shrink-0"
          />
        }
      >
        <ChartBarIcon />
      </TooltipTrigger>
      <TooltipContent>{m.tx_summary()}</TooltipContent>
    </Tooltip>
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
            record: undefined,
            plan: undefined,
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
  const { period, range, resolve, first, today, startDay, filter } = usePeriod();
  // deleted rows are read only with `deleted=true`; no total counts them
  const all = useTransactions({
    account: search.account,
    ...filter,
    includeDeleted: search.deleted === true,
  }).data;
  const markers = useReminderMarkers().data;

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
  const filtered = activeFilters(search) > 0;
  const setFilters = (change: TransactionFilters) =>
    void navigate({ search: (prev) => ({ ...prev, ...change }) });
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

  // The planned operations a tab lists, as the transactions they plan, the filters and the search
  // applied to them too. The advanced view's table lists what was recorded only.
  const tab = advanced ? undefined : search.planned;
  const plannedOf = (which: PlannedTab | undefined) =>
    plannedIn(markers ?? [], {
      tab: which,
      range,
      all: period === "all",
      today,
      account: search.account,
    })
      .map((marker) => ({ marker, transaction: transactionOf(marker, marker.date) }))
      .filter(
        ({ transaction }) =>
          matchesFilters(transaction, search, ledger) &&
          matchesSearch(transaction, search.q ?? "", ledger),
      );
  const planned = useMemo(
    () => (advanced ? [] : plannedOf(tab)),
    [advanced, tab, markers, range.from, range.to, period, today, search, ledger],
  );
  const missedCount = useMemo(
    () => (advanced ? 0 : tab === "missed" ? planned.length : plannedOf("missed").length),
    [advanced, tab, planned, markers, range.from, range.to, period, today, search, ledger],
  );
  const plannedById = useMemo(
    () => new Map<string, ReminderMarker>(planned.map(({ marker }) => [marker.id, marker])),
    [planned],
  );
  const groups = useMemo(() => {
    const plannedRows = planned.map(({ transaction }) => transaction);
    if (tab === undefined) return groupWithPlanned(shown, plannedRows, context);
    // what is to come runs soonest first; what was missed, latest first, as the list does
    const order = tab === "upcoming" ? 1 : -1;
    return groupByDay(
      plannedRows.sort((a, b) => order * a.date.localeCompare(b.date)),
      context,
    );
  }, [tab, planned, shown, context]);

  // Ticked rows, for merging. Only the shown ones count, in list order, so a row that a search or
  // another period hides is never merged unseen.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  // the planned tabs list no recorded rows, so none is ticked there
  const selected = useMemo(
    () => (tab ? [] : shown.filter((t) => ticked.has(t.id))),
    [tab, shown, ticked],
  );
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
  const [linking, setLinking] = useState<ReminderMarker>();
  const restore = useRestoreTransaction();
  const deleteWithUndo = useDeleteWithUndo();
  // A selection with deleted rows offers only Restore: changing or merging a deleted row would
  // write it back still deleted.
  const deletedSelected = selected.filter((t) => t.deleted);

  return (
    <>
      <Header missed={missedCount} />
      {/* The panes open beside the toolbar and the list, under the header, so opening one never
          moves the title's row. */}
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-3 max-sm:gap-2">
          {/* The search, Filter and Summary on one line that does not wrap, on a phone too: a line
            that does not fit scrolls sideways, so a filter chip coming or going, or a pane opening
            beside the list, never moves the list. */}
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
                <FilteredSearch
                  ledger={ledger}
                  filters={search}
                  account={search.account}
                  query={search.q ?? ""}
                  onFiltersChange={setFilters}
                  onAccountClear={() =>
                    void navigate({ search: (prev) => ({ ...prev, account: undefined }) })
                  }
                  onQueryChange={(q) =>
                    void navigate({
                      search: (prev) => ({ ...prev, q: q || undefined }),
                      replace: true,
                    })
                  }
                  className="min-w-0 flex-1 sm:min-w-48 sm:max-w-xl"
                />
                <FilterMenu ledger={ledger} filters={search} onFiltersChange={setFilters} />
                {!phone && periodPicker}
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  {advanced && <ColumnsMenu />}
                  {!tab && <SummaryToggle />}
                </div>
              </ScrollRow>
            )}
            {/* a phone's row has no room for the period beside the search: it takes its own */}
            {phone && periodPicker}
          </PageToolbar>
          <Card className="min-h-0 flex-1 gap-0 py-0">
            {all === undefined ? (
              <div className="p-3">
                <ListSkeleton />
              </div>
            ) : groups.length === 0 && tab ? (
              <Empty className="flex-1">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    {tab === "missed" ? <CheckCircleIcon /> : <CalendarCheckIcon />}
                  </EmptyMedia>
                  <EmptyTitle>
                    {tab === "missed"
                      ? m.tx_planned_missed_empty_title()
                      : m.tx_planned_upcoming_empty_title()}
                  </EmptyTitle>
                  <EmptyDescription>
                    {tab === "missed"
                      ? m.tx_planned_missed_empty_description()
                      : m.tx_planned_upcoming_empty_description()}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    variant="secondary"
                    render={
                      <Link
                        to="/transactions"
                        search={(prev) => ({ ...prev, planned: undefined })}
                      />
                    }
                    nativeButton={false}
                  >
                    {m.tx_planned_missed_leave()}
                  </Button>
                </EmptyContent>
              </Empty>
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
                        <Button variant="secondary" onClick={() => setFilters(NO_FILTERS)}>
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
                            record: undefined,
                            plan: undefined,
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
                planned={plannedById}
                today={today}
                selection={selection}
                onToggle={toggle}
                onLinkPlan={setLinking}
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
        {linking && (
          <LinkPlanDialog marker={linking} ledger={ledger} onClose={() => setLinking(undefined)} />
        )}
        {/* a plan opens where a transaction does, and the two take each other's place */}
        {search.plan && !advanced ? (
          <PlanEditor
            key={search.plan}
            ledger={ledger}
            id={search.plan}
            inPane
            onClose={() => void navigate({ search: (prev) => ({ ...prev, plan: undefined }) })}
          />
        ) : search.open && !advanced ? (
          <EditorPane ledger={ledger} />
        ) : (
          search.summary &&
          !tab &&
          all !== undefined && (
            // deleted rows are listed, never summed or counted
            <SummaryPane
              transactions={shown.filter((t) => !t.deleted)}
              ledger={ledger}
              context={context}
            />
          )
        )}
        {/* the advanced view's form takes the editor's place, on the right */}
        {advanced && <EntryPane ledger={ledger} />}
        {/* the advanced view's right side is its form: a plan opens over it */}
        {search.plan && advanced && (
          <PlanEditor
            key={search.plan}
            ledger={ledger}
            id={search.plan}
            inPane={false}
            onClose={() => void navigate({ search: (prev) => ({ ...prev, plan: undefined }) })}
          />
        )}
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
