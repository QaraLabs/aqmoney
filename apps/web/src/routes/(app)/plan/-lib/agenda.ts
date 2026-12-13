import { groupByDay, type DayGroup } from "#/lib/day-groups.ts";
import type { LedgerContext } from "#/lib/ledger.ts";
import { transactionOf } from "#/lib/schedule.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The Schedule's agenda (DESIGN.md, Plans): every planned operation, as ZenMoney's markers hold
// them. One dated before today is missed: its day came and nothing was recorded or skipped. The
// missed ones stand together on top, so they are never out of reach, and the days to come follow.

/** How many missed operations show before the rest are asked for, so they never bury what is next. */
export const MISSED_SHOWN = 5;

export interface Agenda {
  /** Latest first. */
  readonly missed: readonly Transaction[];
  /** From today on, soonest first, with what each day plans to spend and earn. */
  readonly days: readonly DayGroup[];
  /** The marker behind each listed operation, by its row's id. */
  readonly markers: ReadonlyMap<string, ReminderMarker>;
}

export function agendaOf(
  markers: readonly ReminderMarker[],
  options: {
    today: string;
    context: LedgerContext;
    matches: (transaction: Transaction) => boolean;
  },
): Agenda {
  const { today, context, matches } = options;
  const listed = new Map<string, ReminderMarker>();
  const rows: Transaction[] = [];
  for (const marker of markers) {
    if (marker.state !== "planned") continue;
    const transaction = transactionOf(marker, marker.date);
    if (!matches(transaction)) continue;
    listed.set(marker.id, marker);
    rows.push(transaction);
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return {
    missed: rows.filter((t) => t.date < today).reverse(),
    days: groupByDay(
      rows.filter((t) => t.date >= today),
      context,
    ),
    markers: listed,
  };
}

/** The row or day heading a picked day scrolls to: its own, or else the next day that has a plan. */
export function agendaTarget(agenda: Agenda, day: string): string | undefined {
  const missed = agenda.missed.find((t) => t.date === day);
  if (missed) return missed.id;
  const next = agenda.days.find((group) => group.date >= day) ?? agenda.days.at(-1);
  return next && `day-${next.date}`;
}
