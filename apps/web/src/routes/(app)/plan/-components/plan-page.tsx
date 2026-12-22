import { PlusIcon, WarningIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useMemo } from "react";

import { MonthPicker, YearPicker } from "#/components/month-picker.tsx";
import { CustomizeBlocks, PageBlocks } from "#/components/page-blocks.tsx";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import {
  FilterChips,
  FilterMenu,
  REPORT_FILTERS,
  SCHEDULE_FILTERS,
  useFilters,
} from "#/features/filters/index.ts";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { currentMonth, currentYear, isoDate, shiftMonth, type Month } from "#/lib/month.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { matchesFilters } from "#/lib/transaction-filters.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";

import { agendaOf } from "../-lib/agenda.ts";
import { BudgetCard } from "./budget-card.tsx";
import { BudgetTable } from "./budget-table.tsx";
import { PlanTrajectoryChart, SafeToSpendCard } from "./plan-trajectory-chart.tsx";
import { ScheduleCalendarButton } from "./schedule-calendar.tsx";
import { Schedule } from "./schedule.tsx";

// Plans (DESIGN.md, Plans), in two parts beside the title. Budget sets a limit per category against
// what it took, a month at a time or the whole year as a table; it is ZenMoney's own, so its apps
// show the same. Schedule is the planned operations themselves, missed and to come, in one agenda.

const route = getRouteApi("/(app)/plan/");

export function PlanPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  const { view } = route.useSearch();
  if (state.status === "ready") return <Plans ledger={state.ledger} />;
  return (
    <Page scroll={view !== "schedule"}>
      <PageHeader>
        <PageHeaderTitle className="mr-0">{m.nav_plan()}</PageHeaderTitle>
        <PartSwitch missed={0} />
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
        <Loading />
      )}
    </Page>
  );
}

function Plans({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { view, day } = search;
  const scheduled = view === "schedule";
  const filters = useFilters(scheduled ? SCHEDULE_FILTERS : REPORT_FILTERS);
  const base = ledger.instruments.get(ledger.currency);
  const month = search.month ?? currentMonth(ledger.user.monthStartDay);
  const wide = useMediaQuery("(min-width: 1280px)");

  const markers = useReminderMarkers().data;
  const today = isoDate(new Date());
  const { values } = filters;
  const agenda = useMemo(
    () =>
      markers &&
      agendaOf(markers, {
        today,
        context: {
          currency: ledger.currency,
          rates: ledger.instruments,
          accountsById: ledger.accountsById,
        },
        matches: (transaction) => matchesFilters(transaction, values, ledger),
      }),
    [markers, today, ledger, values],
  );
  const pickDay = (next: string | undefined) =>
    void navigate({ search: (prev) => ({ ...prev, day: next }) });
  // a limit covers every account, so what one account took is not measured against it
  const narrowed = filters.count > 0 ? values : undefined;

  return (
    // the agenda scrolls inside its card, so the header and the calendar stay in place
    <Page scroll={!scheduled}>
      <PageHeader>
        <PageHeaderTitle className="mr-0">{m.nav_plan()}</PageHeaderTitle>
        <PartSwitch missed={agenda?.missed.length ?? 0} />
        <PageHeaderControls className="sm:ml-auto">
          <FilterMenu filters={filters} ledger={ledger} />
          {!scheduled ? (
            view === "year" ? (
              <BudgetYear />
            ) : (
              <BudgetMonth />
            )
          ) : (
            agenda &&
            (!wide || search.plan || search.record) && (
              <ScheduleCalendarButton
                agenda={agenda}
                ledger={ledger}
                day={day}
                onDayChange={pickDay}
              />
            )
          )}
          {scheduled && (
            <Button
              variant="secondary"
              render={
                <Link
                  from="/plan/"
                  to="/plan"
                  search={(prev) => ({ ...prev, plan: "new", record: undefined })}
                />
              }
              nativeButton={false}
              className="max-sm:ml-auto"
            >
              <PlusIcon data-icon="inline-start" />
              {m.plan_new_title()}
            </Button>
          )}
        </PageHeaderControls>
        {/* the schedule and the year's table are one block each: nothing to arrange */}
        {!scheduled && view !== "year" && (
          <CustomizeBlocks
            page="plan"
            labels={{
              safe: m.plan_safe(),
              budget: m.plan_budget(),
              trajectory: m.plan_trajectory_title(),
            }}
          />
        )}
      </PageHeader>
      <FilterChips filters={filters} ledger={ledger} />
      {!base || !agenda ? (
        <Loading />
      ) : scheduled ? (
        <Schedule agenda={agenda} ledger={ledger} filters={filters} onDayChange={pickDay} />
      ) : (
        <>
          {narrowed && (
            <p className="px-1 type-label text-muted-foreground">{m.plan_filtered_note()}</p>
          )}
          {view === "year" ? (
            <BudgetTable
              ledger={ledger}
              base={base}
              year={search.year ?? currentYear()}
              filters={narrowed}
            />
          ) : (
            <PageBlocks
              page="plan"
              blocks={{
                safe: !narrowed && <SafeToSpendCard ledger={ledger} base={base} month={month} />,
                trajectory: !narrowed && (
                  <PlanTrajectoryChart ledger={ledger} base={base} month={month} />
                ),
                budget: (
                  <BudgetCard
                    ledger={ledger}
                    base={base}
                    month={month}
                    kind={search.kind ?? "expense"}
                    filters={narrowed}
                    onKindChange={(next) =>
                      void navigate({
                        search: (prev) => ({
                          ...prev,
                          kind: next === "income" ? "income" : undefined,
                        }),
                        replace: true,
                      })
                    }
                  />
                ),
              }}
            />
          )}
        </>
      )}
    </Page>
  );
}

function Loading() {
  return (
    <Card aria-busy aria-label={m.status_loading()}>
      <CardContent className="flex flex-col gap-3">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-64 w-full" />
      </CardContent>
    </Card>
  );
}

// Budget or Schedule, following the title. Schedule counts what was missed, whichever part shows.
function PartSwitch({ missed }: { missed: number }) {
  const { view } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <SegmentedControl
      aria-label={m.plan_view()}
      values={["budget", "schedule"] as const}
      value={view === "schedule" ? "schedule" : "budget"}
      onValueChange={(next) =>
        void navigate({
          search: ({ accounts, month }) => ({
            accounts,
            month,
            view: next === "schedule" ? "schedule" : undefined,
          }),
        })
      }
      className="max-sm:ml-auto"
    >
      <ToggleGroupItem value="budget">{m.plan_budget()}</ToggleGroupItem>
      <ToggleGroupItem value="schedule">
        {m.plan_schedule()}
        {missed > 0 && (
          <Badge variant="caution" aria-label={m.plan_missed_count({ count: missed })}>
            {missed}
          </Badge>
        )}
      </ToggleGroupItem>
    </SegmentedControl>
  );
}

// A month's budget or the year's table: the period's unit, so it is chosen where the period is, at
// the top of its picker. A year opens on the year of the month that was showing.
function UnitSwitch() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const month = search.month ?? currentMonth(useMonthStartDay());
  return (
    <SegmentedControl
      aria-label={m.plan_unit()}
      values={["budget", "year"] as const}
      value={search.view === "year" ? "year" : "budget"}
      onValueChange={(next) => {
        const year = Number(month.slice(0, 4));
        void navigate({
          search: (prev) => ({
            ...prev,
            view: next === "year" ? "year" : undefined,
            year: next === "year" && year !== currentYear() ? year : undefined,
          }),
          replace: true,
        });
      }}
      className="w-full *:flex-1"
    >
      <ToggleGroupItem value="budget">{m.month_picker_label()}</ToggleGroupItem>
      <ToggleGroupItem value="year">{m.plan_year()}</ToggleGroupItem>
    </SegmentedControl>
  );
}

// The budget's month, with the same shortcuts as on Overview and Breakdown: `←` and `→`.
function BudgetMonth() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const now = currentMonth(useMonthStartDay());
  const month = search.month ?? now;
  const show = (next: Month) =>
    void navigate({ search: (prev) => ({ ...prev, month: next === now ? undefined : next }) });
  const first = useFirstMonth();
  useHotkey(shortcuts.previousMonth, () => show(shiftMonth(month, -1)), {
    ...monthStepOptions,
    enabled: first === undefined || month > first,
  });
  useHotkey(shortcuts.nextMonth, () => show(shiftMonth(month, 1)), monthStepOptions);
  return (
    <MonthPicker
      month={month}
      first={first}
      onMonthChange={show}
      header={<UnitSwitch />}
      className="max-sm:min-w-0 max-sm:flex-1"
    />
  );
}

// The table's year, stepped like a month, with the same keys. Like the month, it stops at the
// first one with a transaction; there is nothing to plan against before it.
function BudgetYear() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const now = currentYear();
  const year = search.year ?? now;
  // the router would carry the table's scroll over to the new year; the table places itself
  const show = (next: number) =>
    void navigate({
      search: (prev) => ({ ...prev, year: next === now ? undefined : next }),
      resetScroll: false,
    });
  const first = useFirstMonth();
  const firstYear = first === undefined ? undefined : Number(first.slice(0, 4));
  useHotkey(shortcuts.previousMonth, () => show(year - 1), {
    ...monthStepOptions,
    enabled: firstYear === undefined || year > firstYear,
  });
  useHotkey(shortcuts.nextMonth, () => show(year + 1), monthStepOptions);
  return (
    <YearPicker
      year={year}
      first={firstYear}
      onYearChange={show}
      header={<UnitSwitch />}
      className="max-sm:min-w-0 max-sm:flex-1"
    />
  );
}
