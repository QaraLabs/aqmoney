import type { SyncErrorCode } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

/** A sync failure in the reader's language, by its code. */
export function syncErrorMessage(code: SyncErrorCode): string {
  switch (code) {
    case "network":
      return m.sync_error_network();
    case "unauthorized":
      return m.sync_error_unauthorized();
    case "rate-limited":
      return m.sync_error_rate_limited();
    case "server":
      return m.sync_error_server();
    case "bad-request":
    case "not-accepted":
      return m.sync_error_rejected();
    case "invalid-response":
      return m.sync_error_invalid_response();
    case "partial":
      return m.sync_error_partial();
    case "outdated":
      return m.sync_error_outdated();
    case "history":
      return m.sync_error_history();
    case "unknown":
      return m.sync_error_unknown();
  }
}
