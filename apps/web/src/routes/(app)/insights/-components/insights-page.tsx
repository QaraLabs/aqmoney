import { getRouteApi, Link } from "@tanstack/react-router";

import { groupTitle } from "#/components/blocks/accounts-panel/index.ts";
import { BreakdownBlock } from "#/components/breakdown/breakdown-block.tsx";
import { KindSwitch } from "#/components/kind-switch.tsx";
import { LedgerError } from "#/components/ledger-error.tsx";
import { PageBack } from "#/components/page-back.tsx";
import { Page, PageHeader, PageHeaderActions, PageHeaderTitle } from "#/components/page.tsx";
import { PhoneMark, SettingsLink } from "#/components/phone-header.tsx";
import { BarsSkeleton, RowsSkeleton } from "#/components/skeletons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { useEventExclusion, useHasEvents } from "@aqmoney/core/events/use-events.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useInsights } from "@aqmoney/core/insights/use-insights.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Findings } from "./findings.tsx";
import { MoreScreens } from "./more-screens.tsx";
import { GroupAccounts, Worth, WorthGroups } from "./worth.tsx";

// A phone's longer view (DESIGN.md, Insights), as the iPhone app has it, where Budget is the month: one period for all of it,
// chosen under the chart. What there is, what is worth noticing, and where the money went and came from.

const route = getRouteApi("/(app)/insights/");

/** What every part of the page reads. */
export interface Subject {
  ledger: Ledger;
  /** The main currency, with its rate. */
  base: Instrument;
}

export function InsightsPage() {
  const state = useLedger();
  const { group } = route.useSearch();
  const base = state.ledger?.instruments.get(state.ledger.currency);
  return (
    <Page>
      <PageHeader>
        {group ? (
          <PageBack
            render={
              <Link
                from="/insights/"
                to="/insights"
                search={(prev) => ({ ...prev, group: undefined })}
              />
            }
          />
        ) : (
          <PhoneMark />
        )}
        <PageHeaderTitle className={group ? undefined : "sr-only"}>
          {group ? groupTitle[group]() : m.tab_insights()}
        </PageHeaderTitle>
        {!group && (
          <PageHeaderActions>
            <SettingsLink />
          </PageHeaderActions>
        )}
      </PageHeader>
      {state.status === "error" ? (
        <LedgerError code={state.error.code} />
      ) : state.ledger && base ? (
        <Insights ledger={state.ledger} base={base} />
      ) : (
        <div className="flex flex-col gap-8 pt-6" aria-busy aria-label={m.status_loading()}>
          <BarsSkeleton className="h-64" />
          <RowsSkeleton count={4} />
        </div>
      )}
    </Page>
  );
}

function Insights(subject: Subject) {
  const { range = "quarter", kind = "expense", group, withoutEvents } = route.useSearch();
  const navigate = route.useNavigate();
  const { ledger } = subject;
  const hasEvents = useHasEvents();
  const excluded = useEventExclusion(ledger, withoutEvents);
  const insights = useInsights(subject, range, excluded);
  return (
    <>
      <div className="flex flex-col gap-4">
        <Worth
          {...subject}
          group={group}
          range={range}
          onRangeChange={(next) =>
            void navigate({
              search: (prev) => ({ ...prev, range: next === "quarter" ? undefined : next }),
              replace: true,
            })
          }
        />
        {group ? (
          <GroupAccounts group={group} ledger={ledger} />
        ) : (
          <WorthGroups {...subject} range={range} />
        )}
      </div>
      {!group && insights && (
        <>
          <Findings {...subject} insights={insights} />
          <Card plain>
            <CardHeader>
              <CardTitle>{m.analytics_by_category()}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <KindSwitch
                whole
                kind={kind}
                onKindChange={(next) =>
                  void navigate({
                    search: (prev) => ({ ...prev, kind: next === "income" ? next : undefined }),
                    replace: true,
                  })
                }
              />
              {hasEvents && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="self-start"
                  aria-pressed={!!withoutEvents}
                  onClick={() =>
                    void navigate({
                      search: (prev) => ({
                        ...prev,
                        withoutEvents: withoutEvents ? undefined : true,
                      }),
                      replace: true,
                    })
                  }
                >
                  {withoutEvents ? m.event_show() : m.event_hide()}
                </Button>
              )}
              <BreakdownBlock
                key={kind}
                breakdown={insights[kind]}
                ledger={ledger}
                title={kind === "income" ? m.overview_income() : m.overview_expenses()}
                showChange={insights.days.before !== undefined}
                into={{
                  from: insights.days.from,
                  to: insights.days.to,
                  withoutEvents: excluded ? true : undefined,
                }}
              />
            </CardContent>
          </Card>
          <MoreScreens />
        </>
      )}
    </>
  );
}
