import { useSelector } from "@tanstack/react-store";
import { labs, lifeEvents } from "@aqmoney/core/lib/device-preferences.ts";
import { IoWarning } from "react-icons/io5";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";

import { CompareOptions } from "#/components/compare-picker.tsx";
import { KindSwitch } from "#/components/kind-switch.tsx";
import { MonthPicker, YearPicker } from "#/components/month-picker.tsx";
import { PageBack } from "#/components/page-back.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { useFirstMonth } from "@aqmoney/core/hooks/use-first-month.ts";
import { BlocksMenu } from "#/components/page-blocks.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderTitle,
  PageToolbar,
} from "#/components/page.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import {
  FilterBar,
  FilterBarLoading,
  REPORT_FILTERS,
  SavedExclusions,
  useFilters,
  useFiltersToggle,
} from "#/features/filters/index.ts";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { comparisons } from "@aqmoney/core/lib/compare.ts";
import { PERIOD_UNITS, shiftMonth, shiftUnit, unitStart } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { useSyncNow } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { useMonthStartDay } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { NewTransactionButton } from "#/features/transaction-editor/index.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { BreakdownContent } from "./breakdown-content.tsx";
import { BreakdownSkeleton } from "./breakdown-skeleton.tsx";

// Breakdown (DESIGN.md, Breakdown): one month, quarter or year of expenses or income taken apart by category or
// payee. Net worth over months is a page of its own.

const route = getRouteApi("/(app)/analytics/");

const expenseFilters = [...REPORT_FILTERS, "optional"] as const;

export function BreakdownPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  // everything is valued in the main currency, which always has its instrument row
  const base = state.ledger?.instruments.get(state.ledger.currency);
  const { kind = "expense", withoutEvents } = route.useSearch();
  const eventsOn = useSelector(labs.atom, (on) => on.includes("events"));
  const hasEvents = useSelector(lifeEvents.atom, (events) => events.length > 0);
  const navigate = route.useNavigate();
  const filters = useFilters(kind === "income" ? REPORT_FILTERS : expenseFilters);

  const filterBar = useFiltersToggle(filters.count);
  const phone = usePhone();

  const kindSwitch = (
    <KindSwitch
      kind={kind}
      whole={phone}
      onKindChange={(next) =>
        void navigate({
          search: (prev) => ({ ...prev, kind: next === "expense" ? undefined : next }),
          replace: true,
        })
      }
    />
  );

  return (
    <Page>
      <PageHeader>
        <PageBack render={<Link to="/insights" />} />
        <BreakdownControls />
        <PageHeaderActions>
          <NewTransactionButton />
          {state.ledger && filterBar.toggle}
        </PageHeaderActions>
      </PageHeader>
      {phone && <PageToolbar>{kindSwitch}</PageToolbar>}
      {state.ledger ? (
        <PageToolbar className="empty:hidden">
          {filterBar.shown && (
            <FilterBar filters={filters} ledger={state.ledger}>
              {!phone && kindSwitch}
            </FilterBar>
          )}
          {eventsOn && hasEvents && (
            <Button
              size="sm"
              variant={withoutEvents ? "secondary" : "outline"}
              aria-pressed={!!withoutEvents}
              onClick={() =>
                void navigate({
                  search: (prev) => ({ ...prev, withoutEvents: withoutEvents ? undefined : true }),
                })
              }
            >
              {withoutEvents ? m.event_show() : m.event_hide()}
            </Button>
          )}
          <SavedExclusions filters={filters} />
        </PageToolbar>
      ) : (
        state.status !== "error" && (
          <PageToolbar className="max-sm:hidden">
            <FilterBarLoading fields={filters.fields}>{!phone && kindSwitch}</FilterBarLoading>
          </PageToolbar>
        )
      )}
      {base && state.status === "ready" ? (
        <BlocksMenu page="analytics">
          <BreakdownContent ledger={state.ledger} base={base} />
        </BlocksMenu>
      ) : state.status === "error" ? (
        <Card>
          <CardContent>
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
          </CardContent>
        </Card>
      ) : (
        <BreakdownSkeleton />
      )}
    </Page>
  );
}

// Compare belongs to the chosen period.
function BreakdownControls() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const ledger = useLedger().ledger;
  const startDay = useMonthStartDay();
  const now = useCurrentMonth(startDay);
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
  const options = comparisons(month, { today: useToday(), startDay, first, unit });
  const comparison = ledger && (
    <CompareOptions
      base={search.compare}
      comparisons={options}
      onBaseChange={(next) =>
        void navigate({ search: (prev) => ({ ...prev, compare: next }), replace: true })
      }
    />
  );
  // the period's unit is chosen where the period is, at the top of its picker, as on Budget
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
      <PageHeaderTitle>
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
    </>
  );
}
