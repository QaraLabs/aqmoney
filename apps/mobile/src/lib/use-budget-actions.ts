import { useCallback } from "react";

import { budgetRow, finishBudgetChanges } from "@aqmoney/core/budget/budget.ts";
import type {
  BudgetLine,
  FinishBudgetPlan,
  coverOverspending,
} from "@aqmoney/core/budget/budget.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { useSaveBudget, useSaveBudgetChanges } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { showToast, showUndone } from "#/components/toast.tsx";

const failed = () => showUndone(m.editor_save_failed());

/** Raises overspent limits to what was spent, and offers to undo. */
export function useCoverBudget() {
  const { mutateAsync: save } = useSaveBudget();
  return useCallback(
    (raised: ReturnType<typeof coverOverspending>, month: Month, user: number) => {
      if (raised.length === 0) {
        return;
      }
      const rowOf = (line: BudgetLine, amount: Money | null) =>
        budgetRow(
          { month, tag: line.tag.id, kind: "expense", amount: amount?.units ?? null },
          line.row,
          user,
        );
      save(raised.map(({ line, amount }) => rowOf(line, amount))).then(
        () =>
          showToast({
            title: m.budget_covered(),
            tone: "success",
            action: {
              label: m.undo(),
              run: () =>
                void save(raised.map(({ line }) => line.row ?? rowOf(line, null))).catch(failed),
            },
          }),
        failed,
      );
    },
    [save],
  );
}

/** Closes remaining unused limits and open planned markers for a month, with Undo. */
export function useFinishBudget() {
  const { mutateAsync: save } = useSaveBudgetChanges();
  return useCallback(
    (
      plan: FinishBudgetPlan,
      input: { readonly month: Month; readonly kind: BreakdownKind; readonly user: number },
    ) => {
      const { apply, undo } = finishBudgetChanges(plan, input);
      if (!apply.budget?.length && !apply.reminderMarker?.length) {
        return;
      }
      save(apply).then(
        () =>
          showToast({
            title: m.budget_finished(),
            tone: "success",
            action: {
              label: m.undo(),
              run: () => void save(undo).catch(failed),
            },
          }),
        failed,
      );
    },
    [save],
  );
}
