import { Button } from "#/components/ui/button.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { useSaveBudget, useSaveBudgetChanges } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { budgetRow, finishBudgetChanges } from "@aqmoney/core/budget/budget.ts";
import type { BudgetLine, FinishBudgetPlan } from "@aqmoney/core/budget/budget.ts";

const saveFailed = () =>
  toast.add({
    title: m.editor_save_failed(),
    description: m.editor_undone(),
    type: "error",
  });

// Raises overspent limits to what was spent, in one save: every one of them above the rows, or a
// category's own on its row. It replaces limits typed by hand, so it can be undone.
export function CoverButton({
  raised,
  month,
  user,
  ...props
}: {
  raised: ReadonlyArray<{ line: Pick<BudgetLine, "tag" | "row">; amount: Money }>;
  month: Month;
  user: number;
} & Pick<
  React.ComponentProps<typeof Button>,
  "variant" | "size" | "className" | "aria-label" | "children"
>) {
  const save = useSaveBudget();
  const rowOf = (line: Pick<BudgetLine, "tag" | "row">, amount: Money | null) =>
    budgetRow(
      { month, tag: line.tag.id, kind: "expense", amount: amount?.units ?? null },
      line.row,
      user,
    );
  const cover = () =>
    void save.mutateAsync(raised.map(({ line, amount }) => rowOf(line, amount))).then(() => {
      const shown = toast.add({
        title: m.budget_covered(),
        type: "success",
        timeout: 10_000,
        actionProps: {
          children: m.undo(),
          onClick: () => {
            toast.close(shown);
            save
              .mutateAsync(raised.map(({ line }) => line.row ?? rowOf(line, null)))
              .catch(saveFailed);
          },
        },
      });
    }, saveFailed);
  return <Button variant="quiet" disabled={save.isPending} onClick={cover} {...props} />;
}

// Closes remaining unused limits and skips open planned occurrences for the month, in one atomic
// save (never raising an overspent limit). Offers Undo for both the limits and the skipped markers.
export function FinishButton({
  plan,
  month,
  kind,
  user,
  ...props
}: {
  plan: FinishBudgetPlan;
  month: Month;
  kind: BreakdownKind;
  user: number;
} & Pick<
  React.ComponentProps<typeof Button>,
  "variant" | "size" | "className" | "aria-label" | "children"
>) {
  const save = useSaveBudgetChanges();
  const finish = () => {
    const { apply, undo } = finishBudgetChanges(plan, { month, kind, user });
    void save.mutateAsync(apply).then(() => {
      const shown = toast.add({
        title: m.budget_finished(),
        type: "success",
        timeout: 10_000,
        actionProps: {
          children: m.undo(),
          onClick: () => {
            toast.close(shown);
            save.mutateAsync(undo).catch(saveFailed);
          },
        },
      });
    }, saveFailed);
  };
  return <Button variant="quiet" disabled={save.isPending} onClick={finish} {...props} />;
}
