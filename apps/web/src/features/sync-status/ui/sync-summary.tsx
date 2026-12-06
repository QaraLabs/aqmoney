import { ArrowsClockwiseIcon } from "@phosphor-icons/react";

import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { useSyncLabel } from "../lib/use-sync-label.ts";

// The sync state as a line of text with "Sync now", for Settings.
export function SyncSummary() {
  const { status, label, warning } = useSyncLabel();
  const syncNow = useSyncNow();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-col gap-1">
        <p role="status" className={status.error ? "text-negative" : "text-muted-foreground"}>
          {label}
        </p>
        {warning && <p className="text-muted-foreground">{warning}</p>}
      </div>
      <Button variant="secondary" disabled={status.syncing} onClick={() => syncNow.mutate()}>
        {status.syncing ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <ArrowsClockwiseIcon data-icon="inline-start" />
        )}
        {status.error ? m.sync_retry() : m.sync_now()}
      </Button>
    </div>
  );
}
