import { getRouteApi } from "@tanstack/react-router";

import { Pane } from "#/components/page.tsx";
import { TransactionEditor, TransactionEditorSheet } from "#/features/transaction-editor/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { soleAccount } from "@aqmoney/core/lib/transaction-filters.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";

const route = getRouteApi("/(app)/transactions/");

// The detail opens as a 420px pane beside the list on wide screens, and as a sheet below that
// (DESIGN.md, Layout). Which transaction is open is the `open` search param.
export function EditorPane({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const { open, copy, kind } = search;
  const account = soleAccount(search, ledger.joined);
  const navigate = route.useNavigate();
  const wide = useMediaQuery("(min-width: 1280px)");
  if (!open) {
    return null;
  }

  const close = () =>
    void navigate({
      search: (prev) => ({
        ...prev,
        open: undefined,
        copy: undefined,
        kind: undefined,
      }),
    });
  // a new key per opened transaction starts the form afresh
  const editor = (
    <TransactionEditor
      key={`${open}:${copy ?? ""}`}
      ledger={ledger}
      open={open}
      copy={copy}
      account={account}
      start={kind && { kind }}
      // in a sheet the editor holds focus anyway, so it starts in the amount
      focusAmount={!wide}
      onClose={close}
    />
  );

  if (wide) {
    return <Pane>{editor}</Pane>;
  }
  return (
    <TransactionEditorSheet fullScreen onClose={close}>
      {editor}
    </TransactionEditorSheet>
  );
}
