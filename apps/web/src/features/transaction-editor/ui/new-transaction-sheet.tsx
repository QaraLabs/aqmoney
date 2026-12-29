import { useSearch } from "@tanstack/react-router";

import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useOverlay } from "#/lib/navigation.ts";
import { soleAccount } from "@aqmoney/core/lib/transaction-filters.ts";

import { TransactionEditor } from "./transaction-editor.tsx";
import { TransactionEditorSheet } from "./transaction-editor-sheet.tsx";

/** A new transaction over the current screen (`useNewTransaction`), or one that starts with its receipt (`useScanReceipt`). */
export function NewTransactionSheet() {
  const [typing, setTyping] = useOverlay("new-transaction");
  const [scanning, setScanning] = useOverlay("scan-receipt");
  const search = useSearch({ strict: false });
  const state = useLedger();
  if (!(typing || scanning) || state.status !== "ready") {
    return null;
  }

  const close = () => (scanning ? setScanning(false) : setTyping(false));
  return (
    <TransactionEditorSheet fullScreen onClose={close}>
      <TransactionEditor
        ledger={state.ledger}
        open="new"
        account={soleAccount(search, state.ledger.joined)}
        scan={scanning}
        onClose={close}
      />
    </TransactionEditorSheet>
  );
}
