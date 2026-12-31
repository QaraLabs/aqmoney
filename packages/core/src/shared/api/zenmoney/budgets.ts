// Monthly budgets: one row per (tag, month), no id. Saving a row for an existing (tag, month) replaces it.
import { useMutation } from "@tanstack/react-query";

import { fromUnits } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import { shared } from "#/lib/shared.ts";

import { rowsResult, useRows } from "./rows.ts";
import { GLOBAL_BUDGET_TAG } from "./schema.ts";
import type { Budget, DiffPayload } from "./schema.ts";
import { toRows, useReplica } from "./session.ts";

export type { Budget };
export { GLOBAL_BUDGET_TAG };

const ofMonths = shared((rows: ReadonlyArray<Budget>, from: string, to: string) =>
  rows.filter((b) => b.date >= from && b.date <= to),
);

/** Budgets of the months `first` to `last` ('YYYY-MM'), both included. Amounts are in the user's main currency. */
export function useBudgets(first: string, last: string) {
  const rows = useRows((all) => all.budget);
  return rowsResult(rows && ofMonths(rows, `${first}-01`, `${last}-01`));
}

export function useSaveBudget() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Budget | ReadonlyArray<Budget>) => replica().save({ budget: toRows(rows) }),
  });
}

/** Saves budget rows and reminder marker updates in one atomic sync batch. */
export function useSaveBudgetChanges() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (changes: Pick<DiffPayload, "budget" | "reminderMarker">) =>
      replica().save(changes),
  });
}

/**
 * A budget row. `outcome`/`income` are exact limits (locked); leave one out to keep it unlocked, which ZenMoney reads
 * as "0 plus the month's planned operations". `null` tag = uncategorised, GLOBAL_BUDGET_TAG = the month total.
 */
export function buildBudget(
  input: {
    readonly month: string;
    readonly tag: string | null;
    readonly outcome?: Money;
    readonly income?: Money;
  },
  context: { readonly user: number; readonly now?: number },
): Budget {
  return {
    user: context.user,
    changed: context.now ?? Math.floor(Date.now() / 1000),
    tag: input.tag,
    date: `${input.month}-01`,
    income: input.income ? fromUnits(input.income.units) : 0,
    incomeLock: input.income !== undefined,
    outcome: input.outcome ? fromUnits(input.outcome.units) : 0,
    outcomeLock: input.outcome !== undefined,
    isIncomeForecast: false,
    isOutcomeForecast: false,
  };
}
