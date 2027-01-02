// Query keys and options for what the session keeps beside the collections: the sync status and receipts. Everything
// under `zenmoneyKeys.all` is dropped with one filter when the session closes. The sync status is only ever set by the engine
// (`setQueryData`), so it never fetches.
import { queryOptions, skipToken } from "@tanstack/react-query";

import type { SyncStatus } from "./replica.ts";

export const zenmoneyKeys = {
  all: ["zenmoney"] as const,
  syncStatus: () => ["zenmoney", "sync-status"] as const,
  savedSetup: () => ["zenmoney", "saved-setup"] as const,
  people: () => ["zenmoney", "people"] as const,
  accountKey: () => ["zenmoney", "account-key"] as const,
  passkeys: () => ["zenmoney", "passkeys"] as const,
};

export const sessionKeys = {
  state: () => ["session", "state"] as const,
  earlierServer: () => ["session", "earlier-server"] as const,
};

/** The app's lock on this device (shared/lock). */
export const lockKeys = {
  biometrics: () => ["lock", "biometrics"] as const,
  unsent: () => ["lock", "unsent"] as const,
};

export const syncStatusQuery = () =>
  queryOptions<SyncStatus>({
    queryKey: zenmoneyKeys.syncStatus(),
    queryFn: skipToken,
    staleTime: Infinity,
    gcTime: Infinity,
  });
