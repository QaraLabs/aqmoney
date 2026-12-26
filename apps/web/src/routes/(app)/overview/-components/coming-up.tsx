import { CalendarCheckIcon, CaretRightIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";

import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { isoDate } from "#/lib/month.ts";
import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { agendaOf } from "../../plan/-lib/agenda.ts";

// What is planned next, beside the month's transactions (DESIGN.md, Overview): the missed ones
// first, as they wait for an answer, then the days to come. A row opens its day in the schedule,
// where it is saved, skipped or changed.

const SHOWN = 7;
/** Of those, how many may be missed ones, so they never push out what is next. */
const MISSED = 3;

export function ComingUp({
  ledger,
  matches,
  filters,
}: {
  ledger: Ledger;
  matches: (transaction: Transaction) => boolean;
  /** The screen's filters, which the links into the schedule keep. */
  filters: TransactionFilters;
}) {
  const markers = useReminderMarkers().data;
  const today = isoDate(new Date());
  const rows = useMemo(() => {
    if (!markers) return undefined;
    const agenda = agendaOf(markers, {
      today,
      context: {
        currency: ledger.currency,
        rates: ledger.instruments,
        accountsById: ledger.accountsById,
      },
      matches,
    });
    const next = agenda.days.flatMap((day) => day.transactions);
    return [...agenda.missed.slice(0, MISSED), ...next].slice(0, SHOWN);
  }, [markers, today, ledger, matches]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.overview_coming_up()}</CardTitle>
        <CardAction>
          <Button
            variant="quiet"
            size="xs"
            className="-mr-2"
            render={<Link to="/plan" search={{ ...filters, view: "schedule" }} />}
            nativeButton={false}
          >
            {m.plan_schedule()}
            <CaretRightIcon data-icon="inline-end" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {rows?.length === 0 ? (
          <Empty className="flex-1">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CalendarCheckIcon />
              </EmptyMedia>
              <EmptyTitle>{m.plan_empty_title()}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="list-bleed">
            {rows?.map((t) => (
              <li key={t.id}>
                <TransactionRow
                  transaction={t}
                  ledger={ledger}
                  planned={t.date < today ? "missed" : "upcoming"}
                  dated
                  render={
                    <Link to="/plan" search={{ ...filters, view: "schedule", day: t.date }} />
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
