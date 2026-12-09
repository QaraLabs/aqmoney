import { describe, expect, it } from "vite-plus/test";

import { AqMoneyError } from "#/shared/api/aqmoney/account.ts";
import { OAuthError } from "#/shared/api/aqmoney/oauth.ts";
import { m } from "#/shared/i18n/messages.js";

import { aqmoneyErrorMessage } from "./error-message.ts";

const refused = (status: number, body: unknown) => new AqMoneyError(status, body);

describe("AqMoney error messages", () => {
  it("names the import's refusals", () => {
    expect(aqmoneyErrorMessage(refused(409, { error: "account_not_empty" }))).toBe(
      m.import_error_not_empty(),
    );
    expect(aqmoneyErrorMessage(refused(422, { error: "zenmoney_token_rejected" }))).toBe(
      m.auth_error_token(),
    );
    expect(
      aqmoneyErrorMessage(refused(422, { error: "unknown_instrument", codes: ["BTC", "XAU"] })),
    ).toBe(m.import_error_currency({ codes: "BTC, XAU" }));
    expect(aqmoneyErrorMessage(refused(502, { error: "zenmoney_unavailable" }))).toBe(
      m.import_error_unavailable(),
    );
    // a 401 is the AqMoney sign-in, whatever its body
    expect(aqmoneyErrorMessage(refused(401, null))).toBe(m.import_error_signed_out());
  });

  it("names the restore's refusals", () => {
    expect(aqmoneyErrorMessage(refused(400, { error: "invalid_backup" }))).toBe(
      m.restore_error_file(),
    );
    expect(
      aqmoneyErrorMessage(refused(422, { error: "invalid_backup_data", message: "account 1" })),
    ).toBe(m.restore_error_data({ detail: "account 1" }));
  });

  it("tells a callback from another tab from a refused sign-in", () => {
    expect(aqmoneyErrorMessage(new OAuthError("state_mismatch"))).toBe(m.callback_error_state());
    expect(aqmoneyErrorMessage(new OAuthError("access_denied"))).toBe(m.callback_error_denied());
    expect(aqmoneyErrorMessage(new OAuthError("issuer_mismatch"))).toBe(m.callback_error_refused());
  });

  it("reports an unreachable server as such", () => {
    expect(aqmoneyErrorMessage(new TypeError("Failed to fetch"))).toBe(m.aqmoney_error_network());
    expect(aqmoneyErrorMessage(refused(500, "oops"))).toBe(m.aqmoney_error_server());
  });
});
