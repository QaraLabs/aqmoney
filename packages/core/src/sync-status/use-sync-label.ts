import { useSelector } from "@tanstack/react-store";
import { useEffect, useState } from "react";

import { formatAgo } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { useMirror } from "#/shared/api/zenmoney/session.ts";
import { useSyncStatus } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { syncErrorMessage } from "./sync-error-message.ts";

/**
 * The sync state in words ("Synced 3 minutes ago"), kept current as time passes, and the quiet warning of an
 * AqMoney account that also writes to ZenMoney: ZenMoney deleted something to review, ZenMoney is behind, or it
 * refused the token and writing stopped.
 */
export function useSyncLabel() {
  const status = useSyncStatus();
  const mirror = useMirror();
  const locale = useSelector(localeAtom);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Offline with saves waiting is not a failure to report; any other error is.
  const waiting = status.queued > 0 && status.error?.code === "network";
  const label = status.syncing
    ? m.sync_syncing()
    : waiting || (status.queued > 0 && !status.error)
      ? m.sync_queued({ count: status.queued })
      : status.error
        ? syncErrorMessage(status.error.code)
        : status.lastSync === null
          ? m.sync_never()
          : m.sync_done({
              ago: formatAgo(status.lastSync, locale, Math.max(now, status.lastSync)),
            });
  const warning = mirror.refused
    ? m.mirror_refused()
    : mirror.review
      ? m.mirror_review()
      : mirror.behind
        ? m.mirror_behind()
        : undefined;
  return { status, label, warning };
}
