import { CheckIcon, WarningIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";

import { AnalyticsScopeButton } from "#/components/analytics-scope-dialog.tsx";
import { CompareOptions } from "#/components/compare-picker.tsx";
import { KindSwitch } from "#/components/kind-switch.tsx";
import { MonthPicker, YearPicker } from "#/components/month-picker.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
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
import { m } from "#/shared/i18n/messages.js";

import { BreakdownContent } from "./breakdown-content.tsx";
import { BreakdownSkeleton } from "./breakdown-layout.tsx";

// Breakdown (DESIGN.md, Breakdown): one month, quarter or year of expenses or income taken apart by category or
// payee. Trends over months are a page of their own.

const route = getRouteApi("/(app)/analytics/");

export function BreakdownPage() {
  const state = useLedger();
  const syncNow = useSyncNow();
  // everything is valued in the main currency, which always has its instrument row
  const base = state.ledger?.instruments.get(state.ledger.currency);

  return (
    <Page>
      <PageHeader>
        {/* the switch follows the title, so the title does not push it to the end */}
        <PageHeaderTitle className="mr-0">{m.nav_breakdown()}</PageHeaderTitle>
        <BreakdownControls />
      </PageHeader>
      {base && state.status === "ready" ? (
        <BreakdownContent ledger={state.ledger} base={base} />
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

// The page's controls (DESIGN.md, Breakdown): only what changes the whole page. Expenses or income
// says what the page is about, so it sits beside the title, and with it, for expenses, the switch
// to only the optional ones, which narrows that choice. The period is at the row's end, as on every
// screen; its picker chooses a month, a quarter or a year and says what it is compared with. The View menu changes only the chart,
// so it sits in the chart's card. On a phone they take the rows under the title, the switch first,
// all full width.
function BreakdownControls() {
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
  const compareOptions = (
    <CompareOptions
      base={search.compare ?? "previous"}
      comparisons={options}
      onBaseChange={(next) =>
        void navigate({
          search: (prev) => ({ ...prev, compare: next === "previous" ? undefined : next }),
          replace: true,
        })
      }
    />
  );

  return (
    <>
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
        {(search.kind ?? "expense") === "expense" && (
          <Toggle
            variant="outline"
            pressed={search.optional === true}
            onPressedChange={(pressed) =>
              void navigate({
                search: (prev) => ({ ...prev, optional: pressed || undefined }),
                replace: true,
              })
            }
            className="max-sm:w-full"
          >
            {search.optional === true && <CheckIcon data-icon="inline-start" />}
            {m.analytics_optional_only()}
          </Toggle>
        )}
      </PageHeaderControls>
      <PageHeaderControls className="ml-auto">
        {ledger && <AnalyticsScopeButton ledger={ledger} />}
        {unit === "year" ? (
          <YearPicker
            year={Number(month.slice(0, 4))}
            first={first === undefined ? undefined : Number(first.slice(0, 4))}
            onYearChange={(year) =>
              show(shiftMonth(month, (year - Number(month.slice(0, 4))) * 12))
            }
            header={unitSwitch}
            footer={compareOptions}
            className="max-sm:w-full"
          />
        ) : (
          <MonthPicker
            unit={unit}
            month={month}
            first={first}
            onMonthChange={show}
            header={unitSwitch}
            footer={compareOptions}
            className="max-sm:w-full"
          />
        )}
      </PageHeaderControls>
    </>
  );
}
