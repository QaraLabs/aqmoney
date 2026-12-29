import { AqMoneyError } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** What the server's refusal of a members call means to the person who made it. */
export function memberErrorMessage(error: unknown): string {
  if (error instanceof AqMoneyError) {
    if (error.code === "main_user_only") {
      return m.members_error_main_only();
    }
    if (error.code === "password_refused") {
      return m.members_error_password();
    }
    if (error.code === "sign_up_refused") {
      if (error.reason?.startsWith("USER_ALREADY_EXISTS")) {
        return m.members_error_exists();
      }
      if (error.reason === "PASSWORD_TOO_SHORT" || error.reason === "PASSWORD_TOO_LONG") {
        return m.members_error_password();
      }
    }
    if (error.code === "not_found") {
      return m.members_error_gone();
    }
  }
  return m.members_error_failed();
}
