import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { useToday } from "#/hooks/use-today.ts";
import { labs, lifeEvents } from "#/lib/device-preferences.ts";
import type { LifeEvent } from "#/lib/device-preferences.ts";
import { formatDate, formatShortDate } from "#/lib/format-date.ts";
import { shiftDate } from "#/lib/rates.ts";
import type { RateTable } from "#/lib/rates.ts";
import { shared } from "#/lib/shared.ts";
import { useRateTable } from "#/shared/api/rates/queries.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { eventExpense, eventSummary, inEvent, onEventDays, suggestedEvents } from "./events.ts";
import type { SuggestedEvent } from "./events.ts";

// Events (DESIGN.md, Events), in the browser and in the iPhone app.

const NONE: ReadonlyArray<Transaction> = [];

/** The first day any of it is about; the suggestions look a year back. */
const firstDay = shared(
  (transactions: ReadonlyArray<Transaction>, events: ReadonlyArray<LifeEvent>, today: string) => {
    const has = events.map(inEvent);
    return transactions.reduce(
      (min, t) => (t.date < min && has.some((inOne) => inOne(t)) ? t.date : min),
      shiftDate(today, -365),
    );
  },
);

const found = shared(
  (
    transactions: ReadonlyArray<Transaction>,
    ledger: Ledger,
    rates: RateTable,
    today: string,
    events: ReadonlyArray<LifeEvent>,
  ) => {
    const summaryOf = (event: LifeEvent) => eventSummary(event, transactions, ledger, rates, today);
    const ctx = { ...ledger, monthStartDay: ledger.user.monthStartDay, rates };
    return {
      transactions,
      summaries: events.map(summaryOf),
      suggested: suggestedEvents(events, transactions, ctx, today).map(eventOf).map(summaryOf),
    };
  },
);

/** Undefined while it is worked out. */
export function useEvents({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const today = useToday();
  const events = useSelector(lifeEvents.atom);
  const { data } = useTransactions();
  const { table } = useRateTable({
    ledger,
    base,
    today,
    first: firstDay(data ?? NONE, events, today),
    last: today,
  });
  return data && found(data, ledger, table, today, events);
}

export type EventSummary = ReturnType<typeof eventSummary>;

/** Whether there are events to leave out of a report. */
export function useHasEvents(): boolean {
  const on = useSelector(labs.atom, (each) => each.includes("events"));
  const has = useSelector(lifeEvents.atom, (events) => events.length > 0);
  return on && has;
}

/**
 * Tells the expenses and refunds of events, where a report leaves them out; the report and all it opens leave out the same.
 * An event can overlap another.
 */
export function useEventExclusion(ledger: Ledger, withoutEvents: boolean | undefined) {
  const has = useHasEvents();
  const events = useSelector(lifeEvents.atom);
  return useMemo(() => {
    if (!has || !withoutEvents) {
      return undefined;
    }
    const inAny = events.map(inEvent);
    return (t: Transaction) =>
      inAny.some((inOne) => inOne(t)) && eventExpense(t, ledger) !== undefined;
  }, [has, withoutEvents, events, ledger]);
}

/** The id is given once it is kept. */
function eventOf({ name, transactions }: SuggestedEvent): LifeEvent {
  return {
    id: "",
    name,
    participants: [],
    budget: null,
    transactions: transactions.map((t) => t.id),
  };
}

/** Keeps a new one first, and a changed one in its place. */
export function saveEvent(event: LifeEvent) {
  const events = lifeEvents.atom.get();
  lifeEvents.set(
    events.some((e) => e.id === event.id)
      ? events.map((e) => (e.id === event.id ? event : e))
      : [event, ...events],
  );
}

export const removeEvent = (id: string) =>
  lifeEvents.set(lifeEvents.atom.get().filter((e) => e.id !== id));

/** What can be in an event, and what of it is in this one. */
export function eventPurchases(
  event: LifeEvent,
  transactions: ReadonlyArray<Transaction>,
  ledger: Ledger,
) {
  const purchases = transactions.filter((t) => eventExpense(t, ledger));
  const has = inEvent(event);
  return { purchases, picked: purchases.flatMap((t) => (has(t) ? [t.id] : [])) };
}

/** The event with just these purchases: those of its days count by themselves, so only the others are written down. */
export function withPurchases(
  event: LifeEvent,
  ids: ReadonlyArray<string>,
  transactions: ReadonlyArray<Transaction>,
): LifeEvent {
  const picked = new Set(ids);
  const onDays = new Set(transactions.flatMap((t) => (onEventDays(event, t) ? [t.id] : [])));
  return {
    ...event,
    transactions: ids.filter((id) => !onDays.has(id)),
    excluded: [...onDays].filter((id) => !picked.has(id)),
  };
}

const daysText = ({ from, to }: { from: string; to: string }, locale: string) =>
  from === to
    ? formatDate(to, locale)
    : `${formatShortDate(from, locale)} – ${formatDate(to, locale)}`;

/** Its days, how much is in it and who was there. One that is only suggested goes by its purchases' days. */
export function eventDetail({ event, rows }: EventSummary, locale: string): string {
  const [last, first] = [rows[0], rows.at(-1)];
  const days =
    event.days ?? (event.id === "" && first && last ? { from: first.date, to: last.date } : null);
  return [
    ...(days ? [daysText(days, locale)] : []),
    m.event_count({ count: rows.length }),
    ...event.participants,
  ].join(" · ");
}
