import { toast } from "#/components/ui/toast.tsx";
import {
  useDeleteTransaction,
  useRestoreTransaction,
  type Transaction,
} from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

/** Deletes a transaction and says so in a toast with Undo. */
export function useDeleteWithUndo(): (transaction: Transaction) => void {
  const remove = useDeleteTransaction();
  const restore = useRestoreTransaction();
  // Promises, not `mutate` callbacks: the caller (the editor, the row's menu) is gone as soon as the
  // row is, and a callback of an unmounted mutation never runs.
  return (transaction) =>
    void remove.mutateAsync(transaction).then(
      () => {
        // a deleted row stays in ZenMoney, so the toast can take it back
        const shown = toast.add({
          title: m.tx_deleted_toast(),
          type: "success",
          // longer than a plain notice, so there is time to take it back
          timeout: 10_000,
          actionProps: {
            children: m.undo(),
            onClick: () => {
              toast.close(shown);
              restore.mutateAsync(transaction).catch(() =>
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
