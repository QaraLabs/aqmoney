import { toast } from "#/components/ui/toast.tsx";
import {
  useDeleteTransaction,
  useRestoreTransaction,
} from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** Deletes transactions and says so in a toast with Undo, which brings all of them back. */
export function useDeleteWithUndo(): (transactions: ReadonlyArray<Transaction>) => void {
  const remove = useDeleteTransaction();
  const restore = useRestoreTransaction();
  // Promises, not `mutate` callbacks: the caller (the editor, the row's menu) is gone as soon as the
  // row is, and a callback of an unmounted mutation never runs.
  return (transactions) =>
    void remove.mutateAsync(transactions).then(
      () => {
        // the toast can take it back: each is recorded again as a new row
        const shown = toast.add({
          title:
            transactions.length === 1
              ? m.tx_deleted_toast()
              : m.tx_deleted_count_toast({ count: transactions.length }),
          type: "success",
          // longer than a plain notice, so there is time to take it back
          timeout: 10_000,
          actionProps: {
            children: m.undo(),
            onClick: () => {
              toast.close(shown);
              restore.mutateAsync(transactions).catch(() =>
                toast.add({
                  title: m.tx_restore_failed(),
                  description: m.editor_undone(),
                  type: "error",
                }),
              );
            },
          },
        });
      },
      () =>
        toast.add({
          title: m.editor_delete_failed(),
          description: m.editor_undone(),
          type: "error",
        }),
    );
}
