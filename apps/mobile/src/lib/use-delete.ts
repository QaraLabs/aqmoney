import { useCallback } from "react";

import {
  useDeleteTransaction,
  useRestoreTransaction,
} from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { showToast, showUndone } from "#/components/toast.tsx";

/** Deletes at once and offers to take it back, rather than asking first. */
export function useDeleteWithUndo() {
  const { mutateAsync: remove } = useDeleteTransaction();
  const { mutateAsync: restore } = useRestoreTransaction();
  return useCallback(
    (transaction: Transaction) => {
      const done = remove(transaction);
      done.catch(() => showUndone(m.editor_delete_failed()));
      showToast({
        title: m.tx_deleted_toast(),
        action: {
          label: m.undo(),
          run: () =>
            void done
              .then(() => restore(transaction))
              .catch(() => showUndone(m.tx_restore_failed())),
        },
      });
    },
    [remove, restore],
  );
}

export function useRestore() {
  const { mutateAsync: restore } = useRestoreTransaction();
  return useCallback(
    (transaction: Transaction) =>
      void restore(transaction).catch(() => showUndone(m.tx_restore_failed())),
    [restore],
  );
}
