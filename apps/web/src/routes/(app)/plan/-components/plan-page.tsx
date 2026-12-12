import { CalendarBlankIcon, WarningIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";
import { useMemo } from "react";

import { KindSwitch } from "#/components/kind-switch.tsx";
import { MonthPicker, YearPicker } from "#/components/month-picker.tsx";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import { currentMonth, currentYear, monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";

import { BudgetCard } from "./budget-card.tsx";
import { BudgetTable } from "./budget-table.tsx";
import { PaymentCalendar } from "./payment-calendar.tsx";
import { PlanTrajectoryChart } from "./plan-trajectory-chart.tsx";

// Plans (DESIGN.md, Plans): what each category may take. The budget sets a limit per category
// against what it took, a month at a time or the whole year as a table. It is ZenMoney's own, so
// its apps show the same. The planned operations themselves are rows in Transactions.

const route = getRouteApi("/(app)/plan/");

export function PlanPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const state = useLedger();
  const syncNow = useSyncNow();
  // `planned` is an old link's, sent on to Transactions before this renders
  const view = search.view === "year" ? "year" : search.view === "calendar" ? "calendar" : "budget";
  const base = state.ledger?.instruments.get(state.ledger.currency);
  const startDay = state.ledger?.user.monthStartDay ?? 1;
  const month = search.month ?? currentMonth(startDay);
  const markers = useReminderMarkers().data;
  const plannedCount = useMemo(() => {
    if (!markers) return 0;
    const range = monthRange(month, startDay);
    return markers.filter(
      (mk) => mk.state === "planned" && mk.date >= range.from && mk.date < range.to,
    ).length;
  }, [markers, month, startDay]);

  return (
    <Page>
      <PageHeader>
        {/* The budget's side follows the title, as on Breakdown, so the title does not push it to
            the end; the year's table shows both sides. The period is at the row's end. */}
        <PageHeaderTitle className="sm:mr-0">{m.nav_plan()}</PageHeaderTitle>
        {view === "budget" && (
          <PageHeaderControls className="sm:mr-auto">
            <KindSwitch
              kind={search.kind ?? "expense"}
              onKindChange={(next) =>
                void navigate({
                  search: (prev) => ({ ...prev, kind: next === "income" ? "income" : undefined }),
                  replace: true,
                })
              }
              className="max-sm:w-full"
            />
          </PageHeaderControls>
        )}
        <PageHeaderControls className="sm:ml-auto">
          {view !== "year" && (
            <Button
              type="button"
              variant={view === "calendar" ? "secondary" : "outline"}
              size="sm"
              aria-pressed={view === "calendar"}
              onClick={() =>
                void navigate({
                  search: (prev) => ({
                    ...prev,
                    view: view === "calendar" ? undefined : "calendar",
                  }),
                  replace: true,
                })
              }
            >
              <CalendarBlankIcon data-icon="inline-start" />
              {m.plan_calendar_title()}
              {plannedCount > 0 && (
                <span className="ml-1 rounded-full bg-muted px-1.5 text-xs tabular-nums">
                  {plannedCount}
                </span>
              )}
            </Button>
          )}
          {view === "year" ? <BudgetYear /> : <BudgetMonth />}
        </PageHeaderControls>
      </PageHeader>
      {state.status === "ready" && base ? (
        view === "year" ? (
          <BudgetTable ledger={state.ledger} base={base} year={search.year ?? currentYear()} />
        ) : view === "calendar" ? (
          <PaymentCalendar ledger={state.ledger} month={month} />
        ) : (
          <div className="flex flex-col gap-3 max-sm:gap-2">
            <PlanTrajectoryChart ledger={state.ledger} base={base} month={month} />
            <BudgetCard
              ledger={state.ledger}
              base={base}
              month={month}
              kind={search.kind ?? "expense"}
            />
          </div>
        )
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
        <Card aria-busy aria-label={m.status_loading()}>
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
      )}
    </Page>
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
      aria-label={m.plan_view()}
      values={["budget", "calendar", "year"] as const}
      value={search.view === "year" ? "year" : search.view === "calendar" ? "calendar" : "budget"}
      onValueChange={(next) => {
        const year = Number(month.slice(0, 4));
        void navigate({
          search: (prev) => ({
            ...prev,
            view: next === "budget" ? undefined : next,
            year: next === "year" && year !== currentYear() ? year : undefined,
          }),
          replace: true,
        });
      }}
      className="w-full *:flex-1"
    >
      <ToggleGroupItem value="budget">{m.month_picker_label()}</ToggleGroupItem>
      <ToggleGroupItem value="calendar">{m.plan_calendar_title()}</ToggleGroupItem>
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
      className="max-sm:w-full"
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
      className="max-sm:w-full"
    />
  );
}
