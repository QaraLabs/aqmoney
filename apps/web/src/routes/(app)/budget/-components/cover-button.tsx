import { Button } from "#/components/ui/button.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { Money } from "#/lib/money.ts";
import type { Month } from "#/lib/month.ts";
import { useSaveBudget } from "#/shared/api/zenmoney/budgets.ts";
import { m } from "#/shared/i18n/messages.js";

import { budgetRow } from "../-lib/budget.ts";
import type { BudgetLine, coverOverspending } from "../-lib/budget.ts";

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
  raised: ReturnType<typeof coverOverspending>;
  month: Month;
  user: number;
} & Pick<React.ComponentProps<typeof Button>, "size" | "className" | "aria-label" | "children">) {
  const save = useSaveBudget();
  const rowOf = (line: BudgetLine, amount: Money | null) =>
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
