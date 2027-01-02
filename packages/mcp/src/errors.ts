// Human-readable one-line messages for account and network failures, with nothing of the account,
// the key or any request payload.
import { ApiError } from "@aqmoney/engine/vault/api.ts";
import { Unreadable } from "@aqmoney/engine/vault/seal.ts";
import { HistoryBroken, NewerVersion } from "@aqmoney/engine/vault/Vault.ts";

const isApiError = (error: unknown): error is ApiError => error instanceof ApiError;
// oxlint-disable-next-line @nkzw/no-instanceof -- distinguishes the engine's own error classes
const isUnreadable = (error: unknown): error is Unreadable => error instanceof Unreadable;
// oxlint-disable-next-line @nkzw/no-instanceof -- distinguishes the engine's own error classes
const isHistoryBroken = (error: unknown): error is HistoryBroken => error instanceof HistoryBroken;
// oxlint-disable-next-line @nkzw/no-instanceof -- distinguishes the engine's own error classes
const isNewerVersion = (error: unknown): error is NewerVersion => error instanceof NewerVersion;

/** One-line error message for startup failures written to stderr. */
export const describeStartupError = (error: unknown): string => {
  if (isApiError(error)) {
    if (error.status === 401) {
      return "The server did not recognise this account key.";
    }
    if (error.status === 429) {
      return "The server rate-limited this request; try again later.";
    }
    if (error.status >= 500) {
      return "Could not reach the AqMoney server; try again later.";
    }
    return "The AqMoney server refused the sign-in request.";
  }
  if (isUnreadable(error)) {
    return "Could not open the account with this key.";
  }
  if (isHistoryBroken(error)) {
    return "The account's history does not add up.";
  }
  if (isNewerVersion(error)) {
    return "The account was changed by a newer version of the app.";
  }
  return "Could not reach the AqMoney server; check the network and AQMONEY_SERVER.";
};

/**
 * One-line error message returned to the model when refreshing from the server before a tool runs.
 * No write has been attempted yet.
 */
export const describeRefreshError = (error: unknown): string => {
  if (isApiError(error)) {
    if (error.status === 401) {
      return "The AqMoney server rejected this account key.";
    }
    if (error.status === 429) {
      return "The AqMoney server rate-limited this request; try again later.";
    }
    if (error.status >= 500) {
      return "The AqMoney server is unavailable right now; try again later.";
    }
    return "The AqMoney server refused the request.";
  }
  if (isUnreadable(error)) {
    return "Could not open the account with this key.";
  }
  if (isHistoryBroken(error)) {
    return "The account's history does not add up.";
  }
  if (isNewerVersion(error)) {
    return "The account was changed by a newer version of the app.";
  }
  return "The network is down or the AqMoney server could not be reached; try again later.";
};

const UNCERTAIN_WRITE =
  "The AqMoney server could not confirm whether the change was saved (network error or server unavailable). Check the current state, or retry with the same requestId where supported.";

/**
 * One-line error message returned to the model when keeping a write transaction fails.
 * For network and 5xx failures the server may have committed the entry before dropping the
 * response, so we never falsely promise that nothing was saved.
 */
export const describeKeepError = (error: unknown): string => {
  if (isApiError(error)) {
    if (error.status === 401) {
      return "The AqMoney server rejected this account key.";
    }
    if (error.status === 413 || error.code === "account_too_large") {
      return "The account is full; the server refused the change.";
    }
    if (error.status === 429) {
      return "The AqMoney server rate-limited this request; try again later.";
    }
    if (error.status >= 500) {
      return UNCERTAIN_WRITE;
    }
    return "The AqMoney server refused the change.";
  }
  if (isUnreadable(error)) {
    return "Could not open the account with this key.";
  }
  if (isHistoryBroken(error)) {
    return "The account's history does not add up.";
  }
  if (isNewerVersion(error)) {
    return "The account was changed by a newer version of the app.";
  }
  return UNCERTAIN_WRITE;
};
