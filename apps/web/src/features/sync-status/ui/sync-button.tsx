import { IoAlertCircle, IoSync } from "react-icons/io5";
import { useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { SyncDialog } from "#/features/zenmoney-link/index.ts";
import { useMirror } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useSyncNow } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useSyncLabel } from "@aqmoney/core/sync-status/use-sync-label.ts";

// The rail's sync control: the state at a glance (idle, turning, failed) and "sync now" on press.
// The tooltip says when the last sync was or why it failed. When ZenMoney deleted something that is
// still here, the button carries a dot and a press opens "Sync with ZenMoney" to review it.
export function SyncButton({
  side = "right",
  size = "icon-lg",
}: {
  side?: "right" | "top";
  size?: "icon" | "icon-lg";
}) {
  const { status, label, warning } = useSyncLabel();
  const syncNow = useSyncNow();
  const { review } = useMirror();
  const [reviewing, setReviewing] = useState(false);
  const action = status.error ? m.sync_retry() : review ? m.zsync_review() : m.sync_now();
  const detail = warning ? `${label} ${warning}` : label;
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="quiet"
              size={size}
              className="relative"
              aria-label={`${action}. ${detail}`}
              aria-busy={status.syncing || undefined}
              onClick={() => (review && !status.error ? setReviewing(true) : syncNow.mutate())}
            />
          }
        >
          {status.syncing ? (
            <Spinner aria-hidden />
          ) : status.error ? (
            <IoAlertCircle className="text-negative" />
          ) : (
            <IoSync />
          )}
          {review && (
            <span
              aria-hidden
              className="absolute top-1/4 right-1/4 size-2 rounded-full bg-caution"
            />
          )}
        </TooltipTrigger>
        <TooltipContent side={side}>{`${detail} · ${action}`}</TooltipContent>
      </Tooltip>
      <SyncDialog open={reviewing} onOpenChange={setReviewing} />
    </>
  );
}
