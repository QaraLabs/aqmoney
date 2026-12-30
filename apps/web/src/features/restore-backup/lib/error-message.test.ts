import { describe, expect, it } from "vite-plus/test";

import { AqMoneyError } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { restoreErrorMessage } from "./error-message.ts";

const refused = (status: number, body: unknown) => new AqMoneyError(status, body);

describe("restoreErrorMessage", () => {
  it("names the refusals of a restore", () => {
    expect(restoreErrorMessage(refused(400, { error: "invalid_backup" }))).toBe(
      m.restore_error_file(),
    );
    expect(
      restoreErrorMessage(refused(422, { error: "invalid_backup_data", message: "account 1" })),
    ).toBe(m.restore_error_data());
    expect(restoreErrorMessage(refused(409, { error: "account_not_empty" }))).toBe(
      m.restore_error_not_empty(),
    );
    expect(
      restoreErrorMessage(refused(422, { error: "unknown_instrument", codes: ["BTC", "XAU"] })),
    ).toBe(m.restore_error_currency({ codes: "BTC, XAU" }));
    // a 401 is the AqMoney sign-in, whatever its body
    expect(restoreErrorMessage(refused(401, null))).toBe(m.import_error_signed_out());
  });

  it("reports an unreachable server as such", () => {
    expect(restoreErrorMessage(new TypeError("Failed to fetch"))).toBe(m.aqmoney_error_network());
    expect(restoreErrorMessage(refused(500, "oops"))).toBe(m.aqmoney_error_server());
  });
});
