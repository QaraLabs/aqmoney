import { groupByDay, type DayGroup } from "#/lib/day-groups.ts";
import { flowsOf, type LedgerContext } from "#/lib/ledger.ts";
import type { DateRange } from "#/lib/period.ts";
import { shiftDate } from "#/lib/rates.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Planned operations in the Transactions list (DESIGN.md, Planned operations): ZenMoney's planned
// markers shown as rows. One dated before today is missed: its day came and nothing was recorded or
// skipped. The list shows what is due (the missed ones and today's) among the recorded rows; the
// Upcoming and Missed tabs list the planned ones alone.

export const PLANNED_TABS = ["upcoming", "missed"] as const;
/** The planned operations' own tabs (`planned` in the URL); none is the list of what happened. */
export type PlannedTab = (typeof PLANNED_TABS)[number];

/**
 * The planned markers a tab lists: the list takes those due by today, Upcoming those from today
 * on, Missed those before it. A period other than all time keeps them to its dates; one that runs
 * to today (the presets) sets no end to what is still to come.
 */
export function plannedIn(
  markers: readonly ReminderMarker[],
  options: {
    tab: PlannedTab | undefined;
    range: DateRange;
    all: boolean;
    today: string;
    account: string | undefined;
  },
): ReminderMarker[] {
  const { tab, range, all, today, account } = options;
  const to = all || range.to === shiftDate(today, 1) ? null : range.to;
  const due = (date: string) =>
    tab === "upcoming" ? date >= today : tab === "missed" ? date < today : date <= today;
  return markers.filter(
    (mk) =>
      mk.state === "planned" &&
      due(mk.date) &&
      (all || mk.date >= range.from) &&
      (to === null || mk.date < to) &&
      (account === undefined || mk.incomeAccount === account || mk.outcomeAccount === account),
  );
}

/**
 * The list's days with the due planned rows among the recorded ones, newest first, the planned
 * first in their day. A day's figures are what it recorded: a plan counts once it is saved as a
 * transaction.
 */
export function groupWithPlanned(
  recorded: readonly Transaction[],
  planned: readonly Transaction[],
  context: LedgerContext,
): DayGroup[] {
  if (planned.length === 0) return groupByDay(recorded, context);
  const plannedIds = new Set(planned.map((t) => t.id));
  // a stable sort keeps the recorded rows' order within a day, and the planned before them
  const rows = [...planned, ...recorded].sort((a, b) => b.date.localeCompare(a.date));
  return groupByDay(rows, context).map((group) => {
    if (!group.transactions.some((t) => plannedIds.has(t.id))) return group;
    const flows = flowsOf(
      group.transactions.filter((t) => !plannedIds.has(t.id)),
      context,
    );
    return { ...group, expenses: flows.expenses, income: flows.income };
  });
}
