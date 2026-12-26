import { WarningIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";

import { CompareOptions } from "#/components/compare-picker.tsx";
import { KindSwitch } from "#/components/kind-switch.tsx";
import { MonthPicker, YearPicker } from "#/components/month-picker.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import { BlocksMenu } from "#/components/page-blocks.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderControls,
  PageHeaderTitle,
  PageToolbar,
} from "#/components/page.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import {
  FilterChips,
  FilterMenu,
  REPORT_FILTERS,
  SavedExclusions,
  useFilters,
  type Filters,
} from "#/features/filters/index.ts";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import { comparisons } from "#/lib/compare.ts";
import {
  currentMonth,
  isoDate,
  PERIOD_UNITS,
  shiftMonth,
  shiftUnit,
  unitStart,
  type Month,
} from "#/lib/month.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";
import { NewTransactionButton } from "#/features/transaction-editor/index.ts";
import { m } from "#/shared/i18n/messages.js";

import { BreakdownContent } from "./breakdown-content.tsx";
import { BreakdownSkeleton } from "./breakdown-layout.tsx";

// Breakdown (DESIGN.md, Breakdown): one month, quarter or year of expenses or income taken apart by category or
// payee. Trends over months are a page of their own.

const route = getRouteApi("/(app)/analytics/");

const expenseFilters = [...REPORT_FILTERS, "optional"] as const;

export function BreakdownPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  // everything is valued in the main currency, which always has its instrument row
  const base = state.ledger?.instruments.get(state.ledger.currency);
  const { kind } = route.useSearch();
  const filters = useFilters(kind === "income" ? REPORT_FILTERS : expenseFilters);

  return (
    <Page>
      <PageHeader>
        <BreakdownControls filters={filters} />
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
        <BlocksMenu page="analytics">
          <BreakdownContent ledger={state.ledger} base={base} />
        </BlocksMenu>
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
        <BreakdownSkeleton />
      )}
    </Page>
  );
}

// Compare belongs to the chosen period, and Optional only to expense filters.
function BreakdownControls({ filters }: { filters: Filters }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const ledger = useLedger().ledger;
  const startDay = useMonthStartDay();
  const now = currentMonth(startDay);
  const month = search.month ?? now;
  const unit = search.unit ?? "month";
  const show = (next: Month) =>
    void navigate({ search: (prev) => ({ ...prev, month: next === now ? undefined : next }) });
  const first = useFirstMonth();
  useHotkey(shortcuts.previousMonth, () => show(shiftUnit(month, -1, unit)), {
    ...monthStepOptions,
    enabled: first === undefined || unitStart(month, unit) > unitStart(first, unit),
  });
  useHotkey(shortcuts.nextMonth, () => show(shiftUnit(month, 1, unit)), monthStepOptions);
  const options = comparisons(month, { today: isoDate(new Date()), startDay, first, unit });
  const comparison = ledger && (
    <CompareOptions
      base={search.compare}
      comparisons={options}
      onBaseChange={(next) =>
        void navigate({ search: (prev) => ({ ...prev, compare: next }), replace: true })
      }
    />
  );
  // the period's unit is chosen where the period is, at the top of its picker, as on Plans
  const unitSwitch = (
    <SegmentedControl
      aria-label={m.period_picker_label()}
      values={PERIOD_UNITS}
      value={unit}
      onValueChange={(next) =>
        void navigate({
          search: (prev) => ({ ...prev, unit: next === "month" ? undefined : next }),
          replace: true,
        })
      }
      className="w-full *:flex-1"
    >
      <ToggleGroupItem value="month">{m.month_picker_label()}</ToggleGroupItem>
      <ToggleGroupItem value="quarter">{m.period_unit_quarter()}</ToggleGroupItem>
      <ToggleGroupItem value="year">{m.plan_year()}</ToggleGroupItem>
    </SegmentedControl>
  );
  return (
    <>
      {/* the switch follows the title, so the title does not push it to the end */}
      <PageHeaderTitle className="mr-0">
        <span className="sr-only">{m.nav_breakdown()}</span>
        {unit === "year" ? (
          <YearPicker
            title
            year={Number(month.slice(0, 4))}
            first={first === undefined ? undefined : Number(first.slice(0, 4))}
            onYearChange={(year) =>
              show(shiftMonth(month, (year - Number(month.slice(0, 4))) * 12))
            }
            header={unitSwitch}
            footer={comparison}
          />
        ) : (
          <MonthPicker
            title
            unit={unit}
            month={month}
            first={first}
            onMonthChange={show}
            header={unitSwitch}
            footer={comparison}
          />
        )}
      </PageHeaderTitle>
      <PageHeaderControls>
        <KindSwitch
          kind={search.kind ?? "expense"}
          onKindChange={(next) =>
            void navigate({
              search: (prev) => ({ ...prev, kind: next === "expense" ? undefined : next }),
              replace: true,
            })
          }
          className="max-sm:w-full"
        />
      </PageHeaderControls>
      <PageHeaderActions className="ml-auto">
        {ledger && <FilterMenu filters={filters} ledger={ledger} />}
        <NewTransactionButton />
      </PageHeaderActions>
    </>
  );
}
