import { AqMoneyError } from "#/shared/api/aqmoney/account.ts";
import { OAuthError } from "#/shared/api/aqmoney/oauth.ts";
import { InvalidResponseError, ZenMoneyError } from "#/shared/api/zenmoney/client.ts";
import { InvalidTokenError } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

/** A failed connect, in the reader's language. Developer detail stays in the console. */
export function sessionErrorMessage(error: unknown): string {
  if (error instanceof InvalidTokenError) return m.auth_error_token();
  if (error instanceof ZenMoneyError) return m.auth_error_server();
  if (error instanceof InvalidResponseError) return m.auth_error_server();
  // fetch rejects with a TypeError when offline or blocked; the request timeout is a TimeoutError
  if (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "TimeoutError")
  )
    return m.auth_error_network();
  // IndexedDB fails with other DOMExceptions: full disk, blocked storage, private modes
  if (error instanceof DOMException) return m.auth_error_storage();
  return m.auth_error_unknown();
}

/** A failed step of signing in to an AqMoney server, in the reader's language. */
export function aqmoneyErrorMessage(error: unknown): string {
  if (error instanceof OAuthError) {
    if (error.code === "state_mismatch") return m.callback_error_state();
    if (error.code === "access_denied") return m.callback_error_denied();
    return m.callback_error_refused();
  }
  if (error instanceof AqMoneyError) {
    if (error.status === 401) return m.import_error_signed_out();
    switch (error.code) {
      case "signup_disabled":
        return m.signup_error_disabled();
      case "login_taken":
        return m.signup_error_login_taken();
      case "unknown_currency":
        return m.signup_error_currency();
      case "invalid_request":
        return m.signup_error_invalid();
      case "account_not_empty":
        return m.import_error_not_empty();
      case "zenmoney_token_rejected":
        return m.auth_error_token();
      case "unknown_instrument":
        return m.import_error_currency({ codes: error.codes.join(", ") });
      case "invalid_zenmoney_data":
        return m.import_error_data({ detail: error.detail ?? "" });
      case "zenmoney_unavailable":
      case "zenmoney_unexpected_response":
        return m.import_error_unavailable();
      case "zenmoney_account_too_large":
        return m.import_error_too_large();
    }
    return m.aqmoney_error_server();
  }
  if (
    error instanceof ZenMoneyError ||
    error instanceof InvalidResponseError ||
    error instanceof InvalidTokenError
  )
    return m.aqmoney_error_server();
  if (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "TimeoutError")
  )
    return m.aqmoney_error_network();
  return sessionErrorMessage(error);
}
