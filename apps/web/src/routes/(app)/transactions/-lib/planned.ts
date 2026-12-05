import { groupByDay, type DayGroup } from "#/lib/day-groups.ts";
import { flowsOf, type LedgerContext } from "#/lib/ledger.ts";
import type { DateRange } from "#/lib/period.ts";
import { shiftDate } from "#/lib/rates.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Planned operations in the Transactions list (DESIGN.md, Planned operations): ZenMoney's planned
// markers shown as rows among the recorded ones. One dated before today is missed: its day came
// and nothing was recorded or skipped.

/** How far ahead a period that runs to today lists what is planned. */
export const UPCOMING_DAYS = 31;

/**
 * The planned markers a period lists, by date. Missed ones as the period has them (all time: every
 * one); the ones still to come from today to the period's end, or for a month ahead when the
 * period ends today, as all time and the presets do.
 */
export function plannedIn(
  markers: readonly ReminderMarker[],
  options: { range: DateRange; all: boolean; today: string; account: string | undefined },
): ReminderMarker[] {
  const { range, all, today, account } = options;
  const openEnded = all || range.to === shiftDate(today, 1);
  const from = all ? null : range.from;
  const to = openEnded ? shiftDate(today, UPCOMING_DAYS) : range.to;
  return markers.filter(
    (mk) =>
      mk.state === "planned" &&
      (from === null || mk.date >= from) &&
      (mk.date < today ? all || mk.date < range.to : mk.date < to) &&
      (account === undefined || mk.incomeAccount === account || mk.outcomeAccount === account),
  );
}

/**
 * The list's days with the planned rows among the recorded ones, newest first, the planned first
 * in their day. A day's figures are what it recorded; only a day ahead, which holds nothing but
 * plans, shows what it plans to spend and earn.
 */
export function groupWithPlanned(
  recorded: readonly Transaction[],
  planned: readonly Transaction[],
  context: LedgerContext,
  today: string,
): DayGroup[] {
  if (planned.length === 0) return groupByDay(recorded, context);
  const plannedIds = new Set(planned.map((t) => t.id));
  // a stable sort keeps the recorded rows' order within a day, and the planned before them
  const rows = [...planned, ...recorded].sort((a, b) => b.date.localeCompare(a.date));
  return groupByDay(rows, context).map((group) => {
    if (group.date > today || !group.transactions.some((t) => plannedIds.has(t.id))) return group;
    const flows = flowsOf(
      group.transactions.filter((t) => !plannedIds.has(t.id)),
      context,
    );
    return { ...group, expenses: flows.expenses, income: flows.income };
  });
}
