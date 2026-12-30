// Sync status and "sync now". Auto-sync is started and stopped by the session (see session.ts).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { syncStatusQuery } from "./keys.ts";
import { IDLE_STATUS } from "./replica.ts";
import type { SyncError, SyncErrorCode, SyncStatus } from "./replica.ts";
import { sessionFor } from "./session.ts";

export type { SyncError, SyncErrorCode, SyncStatus };

/** Syncing flag, last success, and the last error with a `code` the UI translates. Idle while no session is open. */
export function useSyncStatus(): SyncStatus {
  return useQuery(syncStatusQuery()).data ?? IDLE_STATUS;
}

/** Pulls now. The failure is also in `useSyncStatus().error`. */
export function useSyncNow() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: () => session.syncNow() });
}
