import { CREDIT_PAYMENTS_KEY, creditPayment } from "#/lib/breakdown.ts";
import type { BreakdownKind, MonthBreakdown } from "#/lib/breakdown.ts";
import { categoryOf, flowOf } from "#/lib/ledger.ts";
import { convert, fromUnits, money, negate, subtractMoney, sumMoney } from "#/lib/money.ts";
import type { InstrumentId, Money, Rate, Units } from "#/lib/money.ts";
import { monthRange } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import type { RateTable } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { buildBudget } from "#/shared/api/zenmoney/budgets.ts";
import type { Budget } from "#/shared/api/zenmoney/budgets.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { DiffPayload } from "#/shared/api/zenmoney/schema.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

// A month's budget by category (DESIGN.md, Budget): what each category may take (or bring), against
// what it did. ZenMoney keeps one budget row per category and month, in the main currency. A
// locked side is the plan as typed; an unlocked one is its amount plus the month's planned
// operations in that category, so a category paid by a plan (rent) needs no number of its own.
//
// A top-level category's plan is its own row plus its subcategories' rows, and its actual is
// everything under it, as Breakdown counts it (refunds netted, transfers never counted).

export interface BudgetLine {
  readonly tag: Tag;
  readonly plan: Money;
  readonly actual: Money;
  /**
   * The part of `actual` the plan covers, the only part it can be compared with: nothing without a
   * plan, and in a category with plans on some subcategories only what was recorded in those.
   */
  readonly inPlan: Money;
  /** Planned operations of the month not recorded yet. */
  readonly ahead: Money;
  /** Open (`planned`) reminder markers of the month in this line (for a group, including subcategories). */
  readonly pending: ReadonlyArray<ReminderMarker>;
  /** Recorded (`processed`) reminder markers of the month on this category alone, in the main currency. */
  readonly processed: Money;
  /** The plan was typed; false when it comes from planned operations (or there is none). */
  readonly locked: boolean;
  /** The row as stored, to keep its other side on save; undefined when there is none. */
  readonly row: Budget | undefined;
}

export interface BudgetGroup extends BudgetLine {
  /** The subcategories, then the category itself (`tag`, what was recorded on it directly) when it has any. */
  readonly lines: ReadonlyArray<BudgetLine>;
}

export interface BudgetView {
  readonly groups: ReadonlyArray<BudgetGroup>;
  readonly repayments:
    | Pick<BudgetLine, "plan" | "actual" | "inPlan" | "ahead" | "pending">
    | undefined;
  readonly plan: Money;
  /** What was recorded in the categories that have a plan. */
  readonly inPlan: Money;
  /** The month's whole side, uncategorised included. */
  readonly actual: Money;
  /** What was recorded without a category. */
  readonly uncategorised: Money;
}

export function budgetView(input: {
  readonly month: Month;
  /** The day the user's months start on (`user.monthStartDay`). */
  readonly monthStartDay: number;
  readonly kind: BreakdownKind;
  readonly currency: InstrumentId;
  readonly rates: ReadonlyMap<InstrumentId, Rate>;
  readonly tags: ReadonlyArray<Tag>;
  readonly tagsById: ReadonlyMap<string, Tag>;
  readonly accountsById: ReadonlyMap<string, Account>;
  readonly budgets: ReadonlyArray<Budget>;
  readonly markers: ReadonlyArray<ReminderMarker>;
  /** When set, include scheduled repayments alongside the ordinary category plans. */
  readonly repaymentRates?: RateTable;
  /** The month's breakdown by category on the same side, in `currency`. */
  readonly breakdown: Pick<MonthBreakdown, "groups" | "total">;
}): BudgetView {
  const { kind, currency } = input;
  const zero = money(0, currency);
  const rows = new Map(input.budgets.map((b) => [b.tag, b]));

  // the month's planned operations by category, in the main currency at today's rate
  const { from, to } = monthRange(input.month, input.monthStartDay);
  const planned = new Map<string, Array<Money>>();
  const coming = new Map<string, Array<Money>>();
  const pendingMarkers = new Map<string, Array<ReminderMarker>>();
  const processedMarkers = new Map<string, Array<Money>>();
  const repaymentRates = kind === "expense" ? input.repaymentRates : undefined;
  const plannedRepayments: Array<Money> = [];
  const comingRepayments: Array<Money> = [];
  const pendingRepayments: Array<ReminderMarker> = [];
  for (const mk of input.markers) {
    if (mk.state === "deleted" || mk.date < from || mk.date >= to) {
      continue;
    }
    if (repaymentRates) {
      const payment = creditPayment(mk, {
        accountsById: input.accountsById,
        rates: repaymentRates,
      });
      if (payment) {
        plannedRepayments.push(payment.money);
        if (mk.state === "planned") {
          comingRepayments.push(payment.money);
          pendingRepayments.push(mk);
        }
        continue;
      }
    }
    const flow = flowOf(mk, input.accountsById, input.tagsById);
    const tag = categoryOf(mk, input.tagsById);
    if (flow?.side !== kind || !tag) {
      continue;
    }
    const amount = convert(flow.amount, currency, input.rates).money;
    planned.set(tag.id, [...(planned.get(tag.id) ?? []), amount]);
    if (mk.state === "planned") {
      coming.set(tag.id, [...(coming.get(tag.id) ?? []), amount]);
      pendingMarkers.set(tag.id, [...(pendingMarkers.get(tag.id) ?? []), mk]);
    } else {
      processedMarkers.set(tag.id, [...(processedMarkers.get(tag.id) ?? []), amount]);
    }
  }

  const groupsByKey = new Map(input.breakdown.groups.map((g) => [g.key, g]));
  const repaymentPlan = sumMoney(currency, plannedRepayments);
  const repaymentActual = groupsByKey.get(CREDIT_PAYMENTS_KEY)?.total ?? zero;
  const repayments =
    repaymentPlan.units > 0 || repaymentActual.units !== 0
      ? {
          plan: repaymentPlan,
          actual: repaymentActual,
          inPlan: repaymentPlan.units > 0 ? repaymentActual : zero,
          ahead: sumMoney(currency, comingRepayments),
          pending: pendingRepayments,
        }
      : undefined;
  // a category of the other side shows only when it has a plan on this one
  const hasPlan = (row: Budget | undefined) =>
    row !== undefined && (kind === "expense" ? row.outcome > 0 : row.income > 0);
  const shown = (t: Tag) =>
    (kind === "expense" ? t.showOutcome : t.showIncome) ||
    hasPlan(rows.get(t.id)) ||
    planned.has(t.id);

  const line = (tag: Tag, actual: Money): BudgetLine => {
    const row = rows.get(tag.id);
    const locked = row !== undefined && (kind === "expense" ? row.outcomeLock : row.incomeLock);
    const own = row === undefined ? 0 : kind === "expense" ? row.outcome : row.income;
    const plan = locked
      ? money(own, currency)
      : sumMoney(currency, [money(own, currency), ...(planned.get(tag.id) ?? [])]);
    const ahead = sumMoney(currency, coming.get(tag.id) ?? []);
    const pending = pendingMarkers.get(tag.id) ?? [];
    const processed = sumMoney(currency, processedMarkers.get(tag.id) ?? []);
    return {
      tag,
      plan,
      actual,
      inPlan: plan.units > 0 ? actual : zero,
      ahead,
      pending,
      processed,
      locked,
      row,
    };
  };

  const groups = input.tags
    .filter((t) => t.parent === null && (!t.archive || groupsByKey.has(t.id)) && shown(t))
    .map((top): BudgetGroup => {
      const recorded = groupsByKey.get(top.id);
      const actualOf = (id: string) =>
        recorded?.children.find((c) => c.key === id)?.total ??
        (id === top.id && recorded && recorded.children.length === 0 ? recorded.total : zero);
      const children = input.tags.filter(
        (t) => t.parent === top.id && (!t.archive || actualOf(t.id).units !== 0) && shown(t),
      );
      const self = line(top, actualOf(top.id));
      const lines =
        children.length === 0 ? [] : [...children.map((c) => line(c, actualOf(c.id))), self];
      const total = recorded?.total ?? zero;
      return {
        ...self,
        plan:
          lines.length === 0
            ? self.plan
            : sumMoney(
                currency,
                lines.map((l) => l.plan),
              ),
        actual: total,
        // a plan on the category itself covers everything under it
        inPlan:
          self.plan.units > 0
            ? total
            : sumMoney(
                currency,
                lines.map((l) => l.inPlan),
              ),
        ahead:
          lines.length === 0
            ? self.ahead
            : sumMoney(
                currency,
                lines.map((l) => l.ahead),
              ),
        pending: lines.length === 0 ? self.pending : lines.flatMap((l) => l.pending),
        lines,
      };
    })
    // what has a plan or a figure first, largest plan, then largest actual, then by name
    .sort(
      (a, b) =>
        b.plan.units - a.plan.units ||
        b.actual.units - a.actual.units ||
        a.tag.title.localeCompare(b.tag.title),
    );

  return {
    groups,
    repayments,
    plan: sumMoney(currency, [repaymentPlan, ...groups.map((g) => g.plan)]),
    inPlan: sumMoney(currency, [repayments?.inPlan ?? zero, ...groups.map((g) => g.inPlan)]),
    actual: input.breakdown.total,
    uncategorised: groupsByKey.get("")?.total ?? zero,
  };
}

/**
 * The row to save when a category's plan is typed: the stored row with this side set and locked, the
 * other side kept. An empty plan unlocks the side at 0, which ZenMoney reads as "the planned operations".
 */
export function budgetRow(
  input: {
    readonly month: Month;
    readonly tag: string;
    readonly kind: BreakdownKind;
    /** In the main currency's units; null to clear the plan. */
    readonly amount: Units | null;
  },
  row: Budget | undefined,
  user: number,
): Budget {
  const base = row ?? buildBudget({ month: input.month, tag: input.tag }, { user });
  const value = fromUnits(input.amount ?? 0);
  const locked = input.amount !== null;
  return input.kind === "expense"
    ? { ...base, outcome: value, outcomeLock: locked }
    : { ...base, income: value, incomeLock: locked };
}

const larger = (a: Money, b: Money) => (a.units > b.units ? a : b);

/**
 * The limits to raise, and to what, so nothing in the month is overspent. A category limited on its own
 * row takes everything under it. With limits on its subcategories too, each covers what it took, and
 * the category's own covers what was spent in the ones without a limit.
 */
export function coverOverspending(
  groups: ReadonlyArray<BudgetGroup>,
): ReadonlyArray<{ readonly line: BudgetLine; readonly amount: Money }> {
  return groups.flatMap((group) => {
    const own = group.lines.find((line) => line.tag.id === group.tag.id);
    const others = group.lines.filter((line) => line !== own && line.plan.units > 0);
    const needs =
      !own || others.length === 0
        ? [{ line: group, amount: group.inPlan }]
        : [
            ...others.map((line) => ({ line, amount: line.inPlan })),
            {
              line: own,
              amount: larger(
                own.inPlan,
                subtractMoney(
                  group.inPlan,
                  sumMoney(
                    group.inPlan.instrument,
                    others.map((line) => larger(line.plan, line.inPlan)),
                  ),
                ),
              ),
            },
          ];
    return needs.filter(
      ({ line, amount }) => line.plan.units > 0 && amount.units > line.plan.units,
    );
  });
}

export interface BudgetAdjustment {
  readonly line: BudgetLine;
  /** The new limit in the main currency, or null to clear the typed limit back to unlocked 0. */
  readonly amount: Money | null;
}

export interface FinishBudgetPlan {
  readonly budgets: ReadonlyArray<BudgetAdjustment>;
  readonly markers: ReadonlyArray<ReminderMarker>;
}

export const hasFinishWork = (plan: FinishBudgetPlan): boolean =>
  plan.budgets.length > 0 || plan.markers.length > 0;

/** What a line's plan would be after skipping its open (`planned`) markers, without changing its row. */
function planAfterSkip(line: BudgetLine, kind: BreakdownKind): number {
  if (line.locked) {
    return line.plan.units;
  }
  const own = line.row === undefined ? 0 : kind === "expense" ? line.row.outcome : line.row.income;
  return sumMoney(line.plan.instrument, [money(own, line.plan.instrument), line.processed]).units;
}

/**
 * Lowers a line's remaining unused plan to `targetUnits` (>= 0) after its open planned markers are
 * skipped. Never raises an overspent limit (that is `coverOverspending`).
 */
function lowerLimit(
  line: BudgetLine,
  targetUnits: number,
  kind: BreakdownKind,
): BudgetAdjustment | undefined {
  const goal = Math.max(0, targetUnits);
  if (planAfterSkip(line, kind) <= goal) {
    return undefined;
  }
  const currency = line.plan.instrument;
  if (goal > 0) {
    return { line, amount: { units: goal, instrument: currency } };
  }
  // Clear to unlocked 0 unless a processed marker would keep an unlocked plan above 0.
  return {
    line,
    amount: line.processed.units > 0 ? { units: 0, instrument: currency } : null,
  };
}

/**
 * Closes a single line inside a category for the month: skips its open planned markers and lowers
 * any unused limit to what was actually recorded.
 */
export function finishLine(
  line: BudgetLine,
  group: BudgetGroup,
  kind: BreakdownKind,
): FinishBudgetPlan {
  const own = line.tag.id === group.tag.id;
  let targetUnits = line.actual.units;
  if (own && group.lines.length > 0) {
    const othersPlan = group.lines
      .filter((other) => other.tag.id !== group.tag.id)
      .reduce((sum, other) => sum + other.plan.units, 0);
    targetUnits = Math.max(line.actual.units, group.actual.units - othersPlan);
  }
  const adjustment = lowerLimit(line, targetUnits, kind);
  return {
    budgets: adjustment ? [adjustment] : [],
    markers: line.pending,
  };
}

/**
 * Closes a category and its subcategories for the month: skips open planned markers in the month
 * and lowers unused limits to what was actually recorded, leaving overspent limits intact.
 */
export function finishGroup(group: BudgetGroup, kind: BreakdownKind): FinishBudgetPlan {
  const own = group.lines.find((line) => line.tag.id === group.tag.id);
  if (!own) {
    const adjustment = lowerLimit(group, group.actual.units, kind);
    return {
      budgets: adjustment ? [adjustment] : [],
      markers: group.pending,
    };
  }
  const budgets: Array<BudgetAdjustment> = [];
  let othersPlanAfter = 0;
  for (const child of group.lines) {
    if (child === own) {
      continue;
    }
    const adjustment = lowerLimit(child, child.actual.units, kind);
    if (adjustment) {
      budgets.push(adjustment);
      othersPlanAfter += adjustment.amount?.units ?? 0;
    } else {
      othersPlanAfter += planAfterSkip(child, kind);
    }
  }
  const ownAdjustment = lowerLimit(own, Math.max(0, group.actual.units - othersPlanAfter), kind);
  if (ownAdjustment) {
    budgets.push(ownAdjustment);
  }
  return { budgets, markers: group.pending };
}

/**
 * Closes every remaining unused limit and open planned operation on one side of a month's budget,
 * including scheduled credit repayments when they are part of Expenses.
 */
export function finishBudget(
  view: Pick<BudgetView, "groups" | "repayments">,
  kind: BreakdownKind,
): FinishBudgetPlan {
  const budgets: Array<BudgetAdjustment> = [];
  const markers: Array<ReminderMarker> = [];
  for (const group of view.groups) {
    const part = finishGroup(group, kind);
    budgets.push(...part.budgets);
    markers.push(...part.markers);
  }
  if (kind === "expense" && view.repayments) {
    markers.push(...view.repayments.pending);
  }
  return { budgets, markers };
}

export type BudgetDiff = Pick<DiffPayload, "budget" | "reminderMarker">;

export interface FinishBudgetDiff {
  readonly apply: BudgetDiff;
  readonly undo: BudgetDiff;
}

/** Builds the atomic apply and undo diff payloads for a `FinishBudgetPlan`. */
export function finishBudgetChanges(
  plan: FinishBudgetPlan,
  input: { readonly month: Month; readonly kind: BreakdownKind; readonly user: number },
): FinishBudgetDiff {
  const applyBudgets = plan.budgets.map(({ line, amount }) =>
    budgetRow(
      { month: input.month, tag: line.tag.id, kind: input.kind, amount: amount?.units ?? null },
      line.row,
      input.user,
    ),
  );
  const undoBudgets = plan.budgets.map(
    ({ line }) =>
      line.row ??
      budgetRow(
        { month: input.month, tag: line.tag.id, kind: input.kind, amount: null },
        undefined,
        input.user,
      ),
  );
  const applyMarkers = plan.markers.map((marker) => ({ ...marker, state: "deleted" }));
  const undoMarkers = plan.markers.map((marker) => ({ ...marker, state: "planned" }));
  return {
    apply: {
      ...(applyBudgets.length > 0 && { budget: applyBudgets }),
      ...(applyMarkers.length > 0 && { reminderMarker: applyMarkers }),
    },
    undo: {
      ...(undoBudgets.length > 0 && { budget: undoBudgets }),
      ...(undoMarkers.length > 0 && { reminderMarker: undoMarkers }),
    },
  };
}

/**
 * A plan copied to another month: `target`'s row (or a new one) with this side as `source` has it, the
 * amount and whether it is locked, and the other side kept. No source row copies "no plan".
 */
export function copiedRow(
  input: { readonly month: Month; readonly tag: string; readonly kind: BreakdownKind },
  source: Budget | undefined,
  target: Budget | undefined,
  user: number,
): Budget {
  const base = target ?? buildBudget({ month: input.month, tag: input.tag }, { user });
  return input.kind === "expense"
    ? { ...base, outcome: source?.outcome ?? 0, outcomeLock: source?.outcomeLock ?? false }
    : { ...base, income: source?.income ?? 0, incomeLock: source?.incomeLock ?? false };
}

/**
 * How a category shows in the month's list, where it is folded to one row unless that would hide
 * something: `own` is its own line, `measured` that the plan covers all of it, so it has a bar and
 * what is left; `typed` that its plan is typed on its row, as none of its subcategories has one.
 */
export function groupShape(group: BudgetGroup, kind: BreakdownKind) {
  const children = group.lines.filter((line) => line.tag.id !== group.tag.id);
  const typed = children.every((line) => line.plan.units === 0);
  const measured = group.plan.units > 0 && group.inPlan.units === group.actual.units;
  const over = (line: Pick<BudgetLine, "plan" | "inPlan">) =>
    kind === "expense" && line.plan.units > 0 && leftOfPlan(kind, line).over;
  return {
    typed,
    measured,
    // the category's own part, once it has a figure of its own or its plan is typed there
    lines: group.lines.filter(
      (line) => line.tag.id !== group.tag.id || line.actual.units !== 0 || !typed,
    ),
    // plans on a part of it, or a subcategory over a limit the category as a whole keeps to
    open: group.plan.units > 0 && !typed && (!measured || (!over(group) && children.some(over))),
  };
}

/** The share of the plan used, for the bar; null with no plan. */
export const usedShare = (line: Pick<BudgetLine, "plan" | "inPlan">): number | null =>
  line.plan.units <= 0 ? null : Math.max(0, line.inPlan.units) / line.plan.units;

/**
 * What is left of a plan, read by side. An expense's is the plan less what was spent, negative and
 * `over` when overspent. An income's is what is still to come, never negative: income short of its
 * plan is not overspending. Income over the plan is `over`, as the positive amount it came in over.
 */
export function leftOfPlan(kind: BreakdownKind, line: Pick<BudgetLine, "plan" | "inPlan">) {
  const left = subtractMoney(line.plan, line.inPlan);
  const over = left.units < 0;
  return { value: kind === "income" && over ? negate(left) : left, over };
}
