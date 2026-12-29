import { useMatch, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useOverlay } from "#/lib/navigation.ts";

// On phones the global action opens the same sheet on every screen so it can focus the amount
// within the tap. The desktop Transactions screen opens its own URL-addressable editor.

/** Whether the current screen is Transactions, which has its own editor. */
const useOnTransactions = () =>
  useMatch({ from: "/(app)/transactions/", shouldThrow: false }) !== undefined;

/** Opens a new transaction where the current screen keeps one. */
export function useNewTransaction(): () => void {
  const navigate = useNavigate();
  const onTransactions = useOnTransactions();
  const phone = useMediaQuery("(max-width: 639px)");
  const [, setOpen] = useOverlay("new-transaction");
  return useCallback(() => {
    if (onTransactions && !phone) {
      void navigate({
        to: "/transactions",
        search: (prev) => ({
          ...prev,
          open: "new",
          copy: undefined,
        }),
      });
    } else {
      setOpen(true);
    }
  }, [navigate, onTransactions, phone, setOpen]);
}

/** Opens a new transaction over the current screen with the receipt scanner in front. */
export function useScanReceipt(): () => void {
  const [, setOpen] = useOverlay("scan-receipt");
  return useCallback(() => setOpen(true), [setOpen]);
}
