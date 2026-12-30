import { IoArrowForward, IoWarning } from "react-icons/io5";

import { Alert, AlertDescription } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useSaveTransaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { mergeTransactions } from "../-lib/merge.ts";
import type { MergeProblem } from "../-lib/merge.ts";

const problemText: Record<MergeProblem, () => string> = {
  "not-income-or-expense": m.merge_problem_not_income_or_expense,
  "different-accounts": m.merge_problem_different_accounts,
  "nets-to-zero": m.merge_problem_nets_to_zero,
};

// Merges the selected transactions into one (DESIGN.md, Transactions): the selected rows, an
// arrow, and the one row they become, as the list will show it; Merge saves it and deletes the
// rest. When they cannot be merged, the reason stands in for the result.
export function MergeDialog({
  ledger,
  transactions,
  open,
  onOpenChange,
  onMerged,
}: {
  ledger: Ledger;
  /** In list order, as they were when Merge was pressed; two or more. */
  transactions: ReadonlyArray<Transaction>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The kept row's id and the ids of the deleted ones. */
  onMerged: (kept: string, deleted: ReadonlyArray<string>) => void;
}) {
  const save = useSaveTransaction();
  const result = transactions.length >= 2 ? mergeTransactions(transactions) : null;

  const merge = () => {
    if (!result?.ok) {
      return;
    }
    save.mutate(result.rows, {
      onError: () =>
        toast.add({ title: m.merge_failed(), description: m.editor_undone(), type: "error" }),
    });
    onOpenChange(false);
    onMerged(
      result.merged.id,
      result.rows.filter((t) => t.deleted).map((t) => t.id),
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {result?.ok
              ? result.kind === "expense"
                ? m.merge_title_expense()
                : m.merge_title_income()
              : m.merge_title()}
          </DialogTitle>
          <DialogDescription>{m.merge_description()}</DialogDescription>
        </DialogHeader>
        <div className="grid items-center gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <ul className="flex flex-col gap-1 rounded-2xl bg-surface-raised p-1">
            {transactions.map((t) => (
              <li key={t.id}>
                <TransactionRow transaction={t} ledger={ledger} />
              </li>
            ))}
          </ul>
          <IoArrowForward
            role="img"
            aria-label={m.merge_into()}
            className="size-5 justify-self-center text-muted-foreground max-md:rotate-90"
          />
          {result?.ok ? (
            <div className="rounded-2xl bg-surface-raised p-1">
              <TransactionRow transaction={result.merged} ledger={ledger} />
            </div>
          ) : (
            result && (
              <Alert variant="destructive">
                <IoWarning />
                <AlertDescription>{problemText[result.problem]()}</AlertDescription>
              </Alert>
            )
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m.cancel()}
          </Button>
          <Button disabled={!result?.ok} onClick={merge}>
            {m.merge_action()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
