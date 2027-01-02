import { AqMoneyError } from "#/shared/api/aqmoney/account.ts";
import { InvalidResponseError, ZenMoneyError } from "#/shared/api/zenmoney/client.ts";
import { InvalidTokenError } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

/** A failed connect, in the reader's language. Developer detail stays in the console. */
export function sessionErrorMessage(error: unknown): string {
  if (error instanceof InvalidTokenError) {
    return m.auth_error_token();
  }
  if (error instanceof ZenMoneyError) {
    return m.auth_error_server();
  }
  if (error instanceof InvalidResponseError) {
    return m.auth_error_server();
  }
  // fetch rejects with a TypeError when offline or blocked; the request timeout is a TimeoutError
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

/** Others share the account that was to be moved: the reader is asked whether to move it all the same. */
export const isShared = (error: unknown): boolean =>
  error instanceof AqMoneyError && error.code === "has_members";

/** A failed step of opening, making or moving an AqMoney account, in the reader's language. */
export function aqmoneyErrorMessage(error: unknown): string {
  if (error instanceof InvalidTokenError) {
    return m.account_error_key();
  }
  if (error instanceof AqMoneyError) {
    switch (error.code) {
      case "unauthorized":
        return m.account_error_key();
      case "wrong_credentials":
        return m.move_error_credentials();
      case "shared_account":
        return m.move_error_shared();
      case "has_members":
        return m.move_shared_warning();
      case "too_many_attempts":
      case "too_many_requests":
        return m.account_error_slow_down();
      case "sign_up_closed":
        return m.account_error_closed();
      case "account_too_large":
        return m.account_error_full();
      case "unknown_passkey":
        return m.passkey_unknown();
      case "unsupported_passkey":
        return m.passkey_unsupported();
      case "passkey_exists":
        return m.passkey_exists();
      case "main_user_only":
        return m.members_error_main_only();
      case "account_not_empty":
        return m.import_error_not_empty();
      case "zenmoney_token_rejected":
        return m.auth_error_token();
      case "unknown_instrument":
        return m.import_error_currency({ codes: error.codes.join(", ") });
      case "invalid_zenmoney_data":
        return m.import_error_data();
      case "zenmoney_unavailable":
      case "zenmoney_rejected":
        return m.import_error_unavailable();
      case "zenmoney_account_too_large":
        return m.import_error_too_large();
      case "invalid_backup":
        return m.restore_error_file();
    }
    return m.aqmoney_error_server();
  }
  if (error instanceof ZenMoneyError || error instanceof InvalidResponseError) {
    return m.aqmoney_error_server();
  }
  if (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "TimeoutError")
  ) {
    return m.aqmoney_error_network();
  }
  return sessionErrorMessage(error);
}
