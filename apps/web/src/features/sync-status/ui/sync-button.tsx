import { ArrowsClockwiseIcon, WarningCircleIcon } from "@phosphor-icons/react";

import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { useSyncLabel } from "../lib/use-sync-label.ts";

// The rail's sync control: the state at a glance (idle, turning, failed) and "sync now" on press.
// The tooltip says when the last sync was or why it failed.
export function SyncButton({ side = "right" }: { side?: "right" | "top" }) {
  const { status, label, warning } = useSyncLabel();
  const syncNow = useSyncNow();
  const action = status.error ? m.sync_retry() : m.sync_now();
  const detail = warning ? `${label} ${warning}` : label;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="quiet"
            size="icon-lg"
            aria-label={`${action}. ${detail}`}
            aria-busy={status.syncing || undefined}
            onClick={() => syncNow.mutate()}
          />
        }
      >
        {status.syncing ? (
          <Spinner aria-hidden />
        ) : status.error ? (
          <WarningCircleIcon className="text-negative" />
        ) : (
          <ArrowsClockwiseIcon />
        )}
      </TooltipTrigger>
      <TooltipContent side={side}>{`${detail} · ${action}`}</TooltipContent>
    </Tooltip>
  );
}
