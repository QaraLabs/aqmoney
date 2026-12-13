import { getRouteApi } from "@tanstack/react-router";

import { Card } from "#/components/ui/card.tsx";
import { TransactionEditor, TransactionEditorSheet } from "#/features/transaction-editor/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { soleAccount } from "#/lib/transaction-filters.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { isoDate } from "#/lib/month.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";

import { recordingOf } from "#/lib/schedule.ts";

const route = getRouteApi("/(app)/transactions/");

// The detail opens as a 420px pane beside the list on wide screens, and as a sheet below that
// (DESIGN.md, Layout). Which transaction is open is the `open` search param; with `record`, the new
// one is a planned operation being saved as a transaction (Planned operations).
export function EditorPane({ ledger }: { ledger: Ledger }) {
  const search = route.useSearch();
  const { open, copy, record, kind } = search;
  const account = soleAccount(search);
  const navigate = route.useNavigate();
  const wide = useMediaQuery("(min-width: 1280px)");
  const markers = useReminderMarkers().data;
  if (!open) return null;

  const close = () =>
    void navigate({
      search: (prev) => ({
        ...prev,
        open: undefined,
        copy: undefined,
        record: undefined,
        kind: undefined,
      }),
    });
  // An occurrence already saved or skipped (here or on another device) is no longer planned: the
  // editor opens as a plain new transaction rather than record it twice.
  const marker = record
    ? markers?.find((mk) => mk.id === record && mk.state === "planned")
    : undefined;
  if (record && markers === undefined) return null;
  const plan = marker && { marker, transaction: recordingOf(marker, isoDate(new Date())) };
  // a new key per opened transaction starts the form afresh
  const editor = (
    <TransactionEditor
      key={`${open}:${copy ?? ""}:${record ?? ""}`}
      ledger={ledger}
      open={open}
      copy={copy}
      plan={plan}
      account={account}
      start={kind && { kind }}
      // in a sheet the editor holds focus anyway, so it starts in the amount
      focusAmount={!wide}
      onClose={close}
    />
  );

  if (wide) {
    return <Card className="w-pane shrink-0 gap-0 py-0">{editor}</Card>;
  }
  return <TransactionEditorSheet onClose={close}>{editor}</TransactionEditorSheet>;
}
