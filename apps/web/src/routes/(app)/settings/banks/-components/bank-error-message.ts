import { AqMoneyError } from "#/shared/api/aqmoney/account.ts";
import { m } from "#/shared/i18n/messages.js";

/** What the server's refusal of a bank call means to the person who made it. */
export function bankErrorMessage(error: unknown): string {
  if (error instanceof AqMoneyError) {
    if (error.code === "not_configured") {
      return m.banks_error_not_configured();
    }
    if (error.code === "busy") {
      return m.banks_error_busy();
    }
    if (error.code === "invalid_preferences") {
      return m.banks_error_preferences();
    }
  }
  return m.banks_error_failed();
}
