import { describe, expect, it } from "vite-plus/test";

import { AqMoneyError } from "#/shared/api/aqmoney/account.ts";
import { m } from "#/shared/i18n/messages.js";

import { restoreErrorMessage } from "./error-message.ts";

const refused = (code: string, more?: { codes?: ReadonlyArray<string>; detail?: string }) =>
  new AqMoneyError(code, more);

describe("restoreErrorMessage", () => {
  it("names the refusals of a restore", () => {
    expect(restoreErrorMessage(refused("invalid_backup"))).toBe(m.restore_error_file());
    expect(restoreErrorMessage(refused("invalid_backup_data", { detail: "account 1" }))).toBe(
      m.restore_error_data(),
    );
    expect(restoreErrorMessage(refused("account_not_empty"))).toBe(m.restore_error_not_empty());
    expect(restoreErrorMessage(refused("unknown_instrument", { codes: ["BTC", "XAU"] }))).toBe(
      m.restore_error_currency({ codes: "BTC, XAU" }),
    );
    // a 401 is the AqMoney sign-in, whatever its body
    expect(restoreErrorMessage(refused("unauthorized"))).toBe(m.import_error_signed_out());
  });

  it("reports an unreachable server as such", () => {
    expect(restoreErrorMessage(new TypeError("Failed to fetch"))).toBe(m.aqmoney_error_network());
    expect(restoreErrorMessage(refused("unexpected_answer"))).toBe(m.aqmoney_error_server());
  });
});
