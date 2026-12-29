import { AqMoneyError } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { InvalidResponseError, ZenMoneyError } from "@aqmoney/core/shared/api/zenmoney/client.ts";
import { InvalidTokenError } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/**
 * A failed sync with ZenMoney, in the reader's language. `storedToken`: the ZenMoney token came from this browser's
 * "Also write to ZenMoney", not from the reader.
 */
export function zenmoneySyncErrorMessage(error: unknown, storedToken: boolean): string {
  if (error instanceof AqMoneyError) {
    if (error.status === 401) {
      return m.import_error_signed_out();
    }
    switch (error.code) {
      case "not_linked":
        return m.zsync_error_not_linked();
      case "zenmoney_token_rejected":
        return storedToken ? m.zsync_error_stored_token() : m.auth_error_token();
      case "zenmoney_rejected":
        return m.zsync_error_rejected();
      case "invalid_zenmoney_data":
        return m.zsync_error_data();
      case "zenmoney_unavailable":
      case "zenmoney_unexpected_response":
        return m.zsync_error_unavailable();
      case "zenmoney_account_too_large":
        return m.zsync_error_too_large();
    }
    return m.aqmoney_error_server();
  }
  // fetch rejects with a TypeError when offline or blocked; the request timeout is a TimeoutError
  if (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "TimeoutError")
  ) {
    return m.aqmoney_error_network();
  }
  return m.auth_error_unknown();
}

/** A failed attempt to turn on "Also write to ZenMoney", in the reader's language. */
export function mirrorErrorMessage(error: unknown): string {
  if (error instanceof InvalidTokenError) {
    return m.auth_error_token();
  }
  if (error instanceof ZenMoneyError || error instanceof InvalidResponseError) {
    return m.auth_error_server();
  }
  if (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "TimeoutError")
  ) {
    return m.auth_error_network();
  }
  // IndexedDB fails with other DOMExceptions: full disk, blocked storage, private modes
  if (error instanceof DOMException) {
    return m.auth_error_storage();
  }
  return m.auth_error_unknown();
}
