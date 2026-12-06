import { useMatch, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { useOverlay } from "#/lib/navigation.ts";

// A new transaction starts from any screen. On Transactions it opens in the editor pane, as the
// list's `open=new`; elsewhere it opens over the screen as a sheet (`NewTransactionSheet`), an
// overlay in history, so Back closes it and the screen underneath stays as it was.

/** Whether the current screen is Transactions, which has its own editor. */
export const useOnTransactions = () =>
  useMatch({ from: "/(app)/transactions/", shouldThrow: false }) !== undefined;

/** Opens a new transaction where the current screen keeps one. */
export function useNewTransaction(): () => void {
  const navigate = useNavigate();
  const onTransactions = useOnTransactions();
  const [, setOpen] = useOverlay("new-transaction");
  return useCallback(() => {
    if (onTransactions) {
      void navigate({
        to: "/transactions",
        search: (prev) => ({
          ...prev,
          open: "new",
          copy: undefined,
          record: undefined,
          plan: undefined,
        }),
      });
    } else setOpen(true);
  }, [navigate, onTransactions, setOpen]);
}
