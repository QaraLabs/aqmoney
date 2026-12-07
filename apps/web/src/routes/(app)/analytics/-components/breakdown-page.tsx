import { CheckIcon, WarningIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";

import { CompareOptions } from "#/components/compare-picker.tsx";
import { KindSwitch } from "#/components/kind-switch.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import { comparisons } from "#/lib/compare.ts";
import { currentMonth, isoDate, shiftMonth, type Month } from "#/lib/month.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";

import { BreakdownContent } from "./breakdown-content.tsx";
import { BreakdownSkeleton } from "./breakdown-layout.tsx";

// Breakdown (DESIGN.md, Breakdown): one month of expenses or income taken apart by category or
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
// to only the optional ones, which narrows that choice. The month is at the row's end, as on every
// screen; its picker says what the month is compared with. The View menu changes only the chart,
// so it sits in the chart's card. On a phone they take the rows under the title, the switch first,
// all full width.
function BreakdownControls() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const startDay = useMonthStartDay();
  const now = currentMonth(startDay);
  const month = search.month ?? now;
  const show = (next: Month) =>
    void navigate({ search: (prev) => ({ ...prev, month: next === now ? undefined : next }) });
  const first = useFirstMonth();
  useHotkey(shortcuts.previousMonth, () => show(shiftMonth(month, -1)), {
    ...monthStepOptions,
    enabled: first === undefined || month > first,
  });
  useHotkey(shortcuts.nextMonth, () => show(shiftMonth(month, 1)), monthStepOptions);
  const options = comparisons(month, { today: isoDate(new Date()), startDay, first });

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
        <MonthPicker
          month={month}
          first={first}
          onMonthChange={show}
          footer={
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
          }
          className="max-sm:w-full"
        />
      </PageHeaderControls>
    </>
  );
}
