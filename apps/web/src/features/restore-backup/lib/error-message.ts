import { AqMoneyError } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { ZenMoneyRestoreError } from "@aqmoney/core/shared/api/zenmoney/restore-backup.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** A failed restore of a backup file, in the reader's language. */
export function restoreErrorMessage(error: unknown): string {
  if (error instanceof ZenMoneyRestoreError) {
    switch (error.code) {
      case "account_not_empty":
        return m.restore_zenmoney_not_empty();
      case "invalid_backup_data":
        return m.restore_error_data();
      case "unknown_instrument":
        return m.restore_error_currency({ codes: error.codes.join(", ") });
      case "unconfirmed":
        return m.restore_zenmoney_unconfirmed();
    }
  }
  if (error instanceof AqMoneyError) {
    if (error.status === 401) {
      return m.import_error_signed_out();
    }
    switch (error.code) {
      case "account_not_empty":
        return m.restore_error_not_empty();
      case "invalid_backup":
        return m.restore_error_file();
      case "invalid_backup_data":
        return m.restore_error_data();
      case "unknown_instrument":
        return m.restore_error_currency({ codes: error.codes.join(", ") });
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
