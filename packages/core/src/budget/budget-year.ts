import { CREDIT_PAYMENTS_KEY } from "#/lib/breakdown.ts";
import type { BreakdownKind, MonthBreakdown } from "#/lib/breakdown.ts";
import { money, subtractMoney } from "#/lib/money.ts";
import type { InstrumentId, Money, Rate } from "#/lib/money.ts";
import { monthSchema } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import type { RateTable } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Budget } from "#/shared/api/zenmoney/budgets.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

import { budgetView } from "./budget.ts";
import type { BudgetGroup, BudgetLine } from "./budget.ts";

// A year's budget as one table (DESIGN.md, Budget): each side's categories down, the twelve months
// across. Every month is the month budget (`budgetView`) as Budget shows it; this lays them side by
// side. The rows are every category any month shows, so a category keeps its row in the months it
// has nothing in. A category that has subcategories in any month reads as their sum, with its own
// part as a line under them, as in Budget.

export interface YearCell {
  readonly plan: Money;
  readonly actual: Money;
  /** The part of `actual` the plan covers (`BudgetLine`). */
  readonly inPlan: Money;
  /** The plan was typed; false when it comes from planned operations (or there is none). */
  readonly locked: boolean;
  /** The month's stored row, to keep its other side on save; undefined when there is none. */
  readonly row: Budget | undefined;
}

export interface YearLine {
  /** Unique in its section: the category id, with `:own` for a category's own part. */
  readonly id: string;
  /** null for what has no category. */
  readonly tag: Tag | null;
  /** A category's sum of its subcategories (not editable), a subcategory or own part, or neither. */
  readonly role: "sum" | "child" | "own" | "single";
  /** One per month, January first. */
  readonly cells: ReadonlyArray<YearCell>;
}

export interface YearSection {
  readonly kind: BreakdownKind;
  /** The side's totals per month: every category's plan, and the month's whole side as actual. */
  readonly totals: ReadonlyArray<Pick<YearCell, "plan" | "actual" | "inPlan">>;
  readonly lines: ReadonlyArray<YearLine>;
}

export interface YearView {
  readonly months: ReadonlyArray<Month>;
  readonly income: YearSection;
  readonly expense: YearSection;
  /** Income minus expenses, per month. */
  readonly net: ReadonlyArray<Pick<YearCell, "plan" | "actual">>;
}

/** The twelve months of `year`. */
export const yearMonths = (year: number): Array<Month> =>
  Array.from({ length: 12 }, (_, i) =>
    monthSchema.parse(`${year}-${String(i + 1).padStart(2, "0")}`),
  );

const byTitle = (a: Tag, b: Tag) => a.title.localeCompare(b.title);

const cellOf = (line: BudgetLine): YearCell => ({
  plan: line.plan,
  actual: line.actual,
  inPlan: line.inPlan,
  locked: line.locked,
  row: line.row,
});

export function budgetYear(input: {
  readonly year: number;
  /** The day the user's months start on (`user.monthStartDay`). */
  readonly monthStartDay: number;
  readonly currency: InstrumentId;
  readonly rates: ReadonlyMap<InstrumentId, Rate>;
  readonly tags: ReadonlyArray<Tag>;
  readonly tagsById: ReadonlyMap<string, Tag>;
  readonly accountsById: ReadonlyMap<string, Account>;
  /** The year's budget rows. */
  readonly budgets: ReadonlyArray<Budget>;
  readonly markers: ReadonlyArray<ReminderMarker>;
  readonly repaymentRates?: RateTable;
  /** Each month's breakdown by category, per side; a month without one (ahead) has no actuals. */
  readonly breakdown: (month: Month, kind: BreakdownKind) => MonthBreakdown | undefined;
}): YearView {
  const months = yearMonths(input.year);
  const tagOf = (id: string) => input.tagsById.get(id) ?? [];
  const zero = money(0, input.currency);

  const section = (kind: BreakdownKind): YearSection => {
    const views = months.map((month) => {
      const breakdown = input.breakdown(month, kind);
      const date = `${month}-01`;
      const budgets = input.budgets.filter((b) => b.date === date);
      return {
        budgets,
        uncategorised: breakdown?.groups.find((g) => g.key === "")?.total ?? zero,
        view: budgetView({
          ...input,
          month,
          kind,
          budgets,
          breakdown: breakdown ?? { groups: [], total: zero },
        }),
      };
    });

    // the categories any month shows, and the subcategories any month shows under them
    const children = new Map<string, Set<string>>();
    for (const { view } of views) {
      for (const group of view.groups) {
        const set = children.get(group.tag.id) ?? new Set<string>();
        for (const line of group.lines) {
          if (line.tag.id !== group.tag.id) {
            set.add(line.tag.id);
          }
        }
        children.set(group.tag.id, set);
      }
    }

    const tops = [...children.keys()].flatMap(tagOf).sort(byTitle);

    // a category's cell in a month it does not show: its stored plan, nothing recorded
    const fallback = (index: number, id: string): YearCell => {
      const row = views[index]?.budgets.find((b) => b.tag === id);
      const own = row === undefined ? 0 : kind === "expense" ? row.outcome : row.income;
      const locked = row !== undefined && (kind === "expense" ? row.outcomeLock : row.incomeLock);
      return { plan: money(own, input.currency), actual: zero, inPlan: zero, locked, row };
    };
    const groupIn = (index: number, id: string): BudgetGroup | undefined =>
      views[index]?.view.groups.find((g) => g.tag.id === id);

    const lines: Array<YearLine> = [];
    for (const top of tops) {
      const subs = [...(children.get(top.id) ?? [])].flatMap(tagOf).sort(byTitle);
      if (subs.length === 0) {
        lines.push({
          id: top.id,
          tag: top,
          role: "single",
          cells: months.map((_, i) => {
            const group = groupIn(i, top.id);
            return group ? cellOf(group) : fallback(i, top.id);
          }),
        });
        continue;
      }
      lines.push({
        id: top.id,
        tag: top,
        role: "sum",
        cells: months.map((_, i) => {
          const group = groupIn(i, top.id);
          return group ? cellOf(group) : fallback(i, top.id);
        }),
      });
      for (const sub of subs) {
        lines.push({
          id: sub.id,
          tag: sub,
          role: "child",
          cells: months.map((_, i) => {
            const line = groupIn(i, top.id)?.lines.find((l) => l.tag.id === sub.id);
            return line ? cellOf(line) : fallback(i, sub.id);
          }),
        });
      }
      lines.push({
        id: `${top.id}:own`,
        tag: top,
        role: "own",
        cells: months.map((_, i) => {
          const group = groupIn(i, top.id);
          // a month without subcategories has the category alone: all of it is its own part
          const line = group?.lines.find((l) => l.tag.id === top.id) ?? group;
          return line ? cellOf(line) : fallback(i, top.id);
        }),
      });
    }
    if (views.some(({ view }) => view.repayments)) {
      lines.push({
        id: CREDIT_PAYMENTS_KEY,
        tag: null,
        role: "single",
        cells: views.map(({ view }) => ({
          plan: view.repayments?.plan ?? zero,
          actual: view.repayments?.actual ?? zero,
          inPlan: view.repayments?.inPlan ?? zero,
          locked: false,
          row: undefined,
        })),
      });
    }
    // what was recorded with no category: a figure only, ZenMoney's apps keep no plan for it here
    if (views.some((v) => v.uncategorised.units !== 0)) {
      lines.push({
        id: "",
        tag: null,
        role: "single",
        cells: views.map((v) => ({
          plan: zero,
          actual: v.uncategorised,
          inPlan: zero,
          locked: false,
          row: undefined,
        })),
      });
    }

    return {
      kind,
      totals: views.map(({ view }) => ({
        plan: view.plan,
        actual: view.actual,
        inPlan: view.inPlan,
      })),
      lines,
    };
  };

  const income = section("income");
  const expense = section("expense");
  return {
    months,
    income,
    expense,
    net: months.map((_, i) => {
      const a = income.totals[i];
      const b = expense.totals[i];
      return a && b
        ? { plan: subtractMoney(a.plan, b.plan), actual: subtractMoney(a.actual, b.actual) }
        : { plan: zero, actual: zero };
    }),
  };
}
