import { useSearch } from "@tanstack/react-router";

import { useLedger } from "#/hooks/use-ledger.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { soleAccount } from "#/lib/transaction-filters.ts";

import { TransactionEditor } from "./transaction-editor.tsx";
import { TransactionEditorSheet } from "./transaction-editor-sheet.tsx";

/** A new transaction over the current screen (`useNewTransaction`). */
export function NewTransactionSheet() {
  const [open, setOpen] = useOverlay("new-transaction");
  const account = soleAccount(useSearch({ strict: false }));
  const state = useLedger();
  if (!open || state.status !== "ready") return null;

  const close = () => setOpen(false);
  return (
    <TransactionEditorSheet fullScreen onClose={close}>
      <TransactionEditor ledger={state.ledger} open="new" account={account} onClose={close} />
    </TransactionEditorSheet>
  );
}
