import { groupByDay } from "#/lib/day-groups.ts";
import type { DayGroup } from "#/lib/day-groups.ts";
import { relativeFormat } from "#/lib/intl.ts";
import type { LedgerContext } from "#/lib/ledger.ts";
import { compareDates } from "#/lib/month.ts";
import { dayNumber } from "#/lib/rates.ts";
import { transactionOf } from "#/lib/schedule.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The Schedule's agenda (DESIGN.md, Schedule): every planned operation, as ZenMoney's markers hold
// them. One dated before today is missed: its day came and nothing was recorded or skipped. The
// missed ones stand together on top, so they are never out of reach, and the days to come follow.

/** How many missed operations show before the rest are asked for, so they never bury what is next. */
export const MISSED_SHOWN = 5;

export interface Agenda {
  /** Latest first. */
  readonly missed: ReadonlyArray<Transaction>;
  /** From today on, soonest first, with what each day plans to spend and earn. */
  readonly days: ReadonlyArray<DayGroup>;
  /** The marker behind each listed operation, by its row's id. */
  readonly markers: ReadonlyMap<string, ReminderMarker>;
}

export function agendaOf(
  markers: ReadonlyArray<ReminderMarker>,
  options: {
    today: string;
    context: LedgerContext;
    matches: (transaction: Transaction) => boolean;
  },
): Agenda {
  const { today, context, matches } = options;
  const listed = new Map<string, ReminderMarker>();
  const rows: Array<Transaction> = [];
  for (const marker of markers) {
    if (marker.state !== "planned") {
      continue;
    }
    const transaction = transactionOf(marker, marker.date);
    if (!matches(transaction)) {
      continue;
    }
    listed.set(marker.id, marker);
    rows.push(transaction);
  }
  rows.sort((a, b) => compareDates(a.date, b.date));
  return {
    missed: rows.filter((t) => t.date < today).reverse(),
    days: groupByDay(
      rows.filter((t) => t.date >= today),
      context,
    ),
    markers: listed,
  };
}

/** A day further off than this is read by its date alone. */
const SOON_DAYS = 13;

/** How far off a day is, "today", "in 3 days", while it is soon enough to be read that way. */
export function dayAway(date: string, today: string, locale: string): string | undefined {
  const away = dayNumber(date) - dayNumber(today);
  return away >= 0 && away <= SOON_DAYS ? relativeFormat(locale).format(away, "day") : undefined;
}

/** `dayAway` for a day's heading, which says itself that it is today. */
export const dayNote = (date: string, today: string, locale: string): string | undefined =>
  date === today ? undefined : dayAway(date, today, locale);

/** The row or day heading a picked day scrolls to: its own, or else the next day that has a plan. */
export function agendaTarget(agenda: Agenda, day: string): string | undefined {
  const missed = agenda.missed.find((t) => t.date === day);
  if (missed) {
    return missed.id;
  }
  const next = agenda.days.find((group) => group.date >= day) ?? agenda.days.at(-1);
  return next && `day-${next.date}`;
}
