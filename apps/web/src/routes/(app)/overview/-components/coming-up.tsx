import { IoCalendar, IoChevronForward } from "react-icons/io5";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { Fragment, useMemo, useRef } from "react";

import { ScrollBox } from "#/components/scroll-box.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty.tsx";
import { DayHeader, GroupHeader, TransactionRow } from "#/features/transaction-row/index.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useToday } from "#/hooks/use-today.ts";
import type { DayGroup } from "#/lib/day-groups.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { agendaOf, dayNote } from "../../schedule/-lib/agenda.ts";

// What is planned next, beside the month's transactions (DESIGN.md, Overview) and laid out as they
// are: the missed ones first under a heading of their own, as they wait for an answer, then the days
// to come. A row opens its day in the schedule, where it is saved, skipped or changed.

/** About how many show, scrolling or on a phone; a day is never cut, as its heading totals all of it. */
const SHOWN = 30;
const PHONE_SHOWN = 7;
/** Of those, how many may be missed ones, so they never push out what is next. */
const MISSED = 3;

/** The first days, whole, until they hold `limit` operations. */
function daysUpTo(days: ReadonlyArray<DayGroup>, limit: number): Array<DayGroup> {
  const taken: Array<DayGroup> = [];
  let count = 0;
  for (const day of days) {
    if (count >= limit) {
      break;
    }
    taken.push(day);
    count += day.transactions.length;
  }
  return taken;
}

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
  const scrollRef = useRef<HTMLDivElement>(null);
  const markers = useReminderMarkers().data;
  const today = useToday();
  const locale = useSelector(localeAtom);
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
        matches,
      }),
    [markers, today, ledger, matches],
  );
  const missed = agenda?.missed.slice(0, MISSED) ?? [];
  const limit = useMediaQuery("(max-width: 639px)") ? PHONE_SHOWN : SHOWN;
  const days = agenda && daysUpTo(agenda.days, limit - missed.length);
  const row = (t: Transaction, planned: "missed" | "upcoming") => (
    <li key={t.id}>
      <TransactionRow
        transaction={t}
        ledger={ledger}
        planned={planned}
        render={<Link to="/schedule" search={{ ...filters, day: t.date }} />}
      />
    </li>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.overview_coming_up()}</CardTitle>
        <CardAction>
          <Button
            variant="quiet"
            size="xs"
            className="-mr-2"
            render={<Link to="/schedule" search={filters} />}
            nativeButton={false}
          >
            {m.nav_schedule()}
            <IoChevronForward data-icon="inline-end" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {agenda && missed.length === 0 && days?.length === 0 ? (
          <Empty className="flex-1">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <IoCalendar />
              </EmptyMedia>
              <EmptyTitle>{m.plan_empty_title()}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <ScrollBox ref={scrollRef} className="list-bleed">
            <div>
              {agenda && missed.length > 0 && (
                <>
                  <GroupHeader
                    first
                    title={
                      <>
                        <span className="text-caution">{m.plan_missed_title()}</span>
                        {` · ${agenda.missed.length}`}
                      </>
                    }
                  />
                  <ul>{missed.map((t) => row(t, "missed"))}</ul>
                </>
              )}
              {days?.map((day, i) => (
                <Fragment key={day.date}>
                  <DayHeader
                    first={i === 0 && missed.length === 0}
                    group={day}
                    currency={ledger.currencyOf(ledger.currency)}
                    note={dayNote(day.date, today, locale)}
                  />
                  <ul>{day.transactions.map((t) => row(t, "upcoming"))}</ul>
                </Fragment>
              ))}
            </div>
          </ScrollBox>
        )}
      </CardContent>
    </Card>
  );
}
