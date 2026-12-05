import { CaretLeftIcon, CaretRightIcon, WarningIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";

import { KindSwitch } from "#/components/kind-switch.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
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
import { currentMonth, currentYear, shiftMonth, type Month } from "#/lib/month.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";

import { BudgetCard } from "./budget-card.tsx";
import { BudgetTable } from "./budget-table.tsx";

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
  const view = search.view === "year" ? "year" : "budget";
  const base = state.ledger?.instruments.get(state.ledger.currency);

  return (
    <Page>
      <PageHeader>
        {/* The view switch sits beside the title, so it stays where it is while the controls at
            the row's end change with the view. */}
        <PageHeaderTitle className="sm:mr-0">{m.nav_plan()}</PageHeaderTitle>
        <PageHeaderControls className="sm:mr-auto">
          <SegmentedControl
            aria-label={m.plan_view()}
            values={["budget", "year"] as const}
            value={view}
            onValueChange={(next) =>
              void navigate({
                search: (prev) => ({ ...prev, view: next === "budget" ? undefined : next }),
                replace: true,
              })
            }
            className="max-sm:flex-1"
          >
            <ToggleGroupItem value="budget">{m.plan_budget()}</ToggleGroupItem>
            <ToggleGroupItem value="year">{m.plan_year()}</ToggleGroupItem>
          </SegmentedControl>
        </PageHeaderControls>
        {view === "budget" && (
          <PageHeaderControls>
            <BudgetControls />
          </PageHeaderControls>
        )}
        {view === "year" && (
          <PageHeaderControls>
            <YearControls />
          </PageHeaderControls>
        )}
      </PageHeader>
      {state.status === "ready" && base ? (
        view === "year" ? (
          <BudgetTable ledger={state.ledger} base={base} year={search.year ?? currentYear()} />
        ) : (
          <BudgetCard
            ledger={state.ledger}
            base={base}
            month={search.month ?? currentMonth(state.ledger.user.monthStartDay)}
            kind={search.kind ?? "expense"}
          />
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

// The budget's side and month, as Breakdown has them, with the same shortcuts: `\` and
// `[` `]`.
function BudgetControls() {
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
    <div className="flex items-center gap-2 max-sm:contents">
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
      {/* On a phone the month takes the row under the view switch, where Year has its year, so
          the picker stays put between the two views. */}
      <MonthPicker
        month={month}
        first={first}
        onMonthChange={show}
        className="max-sm:order-first max-sm:w-full"
      />
    </div>
  );
}

// The table's year, stepped like a month: the arrows on its ends, `[` and `]`. Like the month, it
// stops at the first one with a transaction; there is nothing to plan against before it.
function YearControls() {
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
  const canGoBack = first === undefined || year > Number(first.slice(0, 4));
  useHotkey(shortcuts.previousMonth, () => show(year - 1), {
    ...monthStepOptions,
    enabled: canGoBack,
  });
  useHotkey(shortcuts.nextMonth, () => show(year + 1), monthStepOptions);
  return (
    <div
      role="group"
      aria-label={m.plan_year()}
      className="flex h-control items-center gap-1 rounded-4xl border border-input p-px max-sm:w-full max-sm:justify-between"
    >
      <Button
        variant="quiet"
        size="icon-sm"
        aria-label={m.month_picker_previous_year()}
        disabled={!canGoBack}
        onClick={() => show(year - 1)}
      >
        <CaretLeftIcon />
      </Button>
      <span className="min-w-14 text-center type-control tabular-nums" aria-live="polite">
        {year}
      </span>
      <Button
        variant="quiet"
        size="icon-sm"
        aria-label={m.month_picker_next_year()}
        onClick={() => show(year + 1)}
      >
        <CaretRightIcon />
      </Button>
    </div>
  );
}
