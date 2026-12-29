import { IoAdd } from "react-icons/io5";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useMemo } from "react";

import { LedgerError } from "#/components/ledger-error.tsx";
import {
  Page,
  PageHeader,
  PageHeaderActions,
  PageHeaderControls,
  PageHeaderTitle,
  PageToolbar,
} from "#/components/page.tsx";
import { RowsSkeleton } from "#/components/skeletons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import {
  FilterBar,
  FilterBarLoading,
  SCHEDULE_FILTERS,
  useFilters,
} from "#/features/filters/index.ts";
import { useLedger } from "#/hooks/use-ledger.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useToday } from "#/hooks/use-today.ts";
import { matchesFilters } from "#/lib/transaction-filters.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import { agendaOf } from "../-lib/agenda.ts";
import { ScheduleCalendarButton } from "./schedule-calendar.tsx";
import { Schedule } from "./schedule.tsx";

// Schedule (DESIGN.md, Schedule): the planned operations themselves, missed and to come, in one
// agenda. They are ZenMoney's own, so its apps show the same.

const route = getRouteApi("/(app)/schedule/");

export function SchedulePage() {
  const state = useLedger();
  if (state.status === "ready") {
    return <Planned ledger={state.ledger} />;
  }
  return (
    <Page scroll={false}>
      <PageHeader>
        <PageHeaderTitle>{m.nav_schedule()}</PageHeaderTitle>
      </PageHeader>
      {state.status === "error" ? (
        <LedgerError code={state.error.code} />
      ) : (
        <>
          <PageToolbar>
            <FilterBarLoading fields={SCHEDULE_FILTERS} />
          </PageToolbar>
          <Loading />
        </>
      )}
    </Page>
  );
}

function Planned({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { day } = search;
  const filters = useFilters(SCHEDULE_FILTERS);
  const wide = useMediaQuery("(min-width: 1280px)");

  const markers = useReminderMarkers().data;
  const today = useToday();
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

  return (
    // the agenda scrolls inside its card, so the header and the calendar stay in place
    <Page scroll={false}>
      <PageHeader>
        <PageHeaderTitle>{m.nav_schedule()}</PageHeaderTitle>
        <PageHeaderControls>
          {agenda && (!wide || search.plan || search.occurrence || search.record) && (
            <ScheduleCalendarButton
              agenda={agenda}
              ledger={ledger}
              day={day}
              onDayChange={pickDay}
            />
          )}
        </PageHeaderControls>
        <PageHeaderActions>
          <Button
            render={
              <Link
                from="/schedule/"
                to="/schedule"
                search={(prev) => ({
                  ...prev,
                  plan: "new",
                  occurrence: undefined,
                  record: undefined,
                })}
              />
            }
            nativeButton={false}
            aria-label={m.plan_new_title()}
          >
            <IoAdd data-icon="inline-start" />
            <span className="max-sm:hidden">{m.plan_new_title()}</span>
            <span className="sm:hidden">{m.plan_new_short()}</span>
          </Button>
        </PageHeaderActions>
      </PageHeader>
      <PageToolbar>
        <FilterBar filters={filters} ledger={ledger} />
      </PageToolbar>
      {agenda ? (
        <Schedule agenda={agenda} ledger={ledger} filters={filters} onDayChange={pickDay} />
      ) : (
        <Loading />
      )}
    </Page>
  );
}

function Loading() {
  return (
    <Card aria-busy aria-label={m.status_loading()}>
      <CardContent>
        <RowsSkeleton count={7} described />
      </CardContent>
    </Card>
  );
}
