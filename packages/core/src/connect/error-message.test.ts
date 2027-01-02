import { describe, expect, it } from "vite-plus/test";

import { AqMoneyError } from "#/shared/api/aqmoney/account.ts";
import { ZenMoneyError } from "#/shared/api/zenmoney/client.ts";
import { InvalidTokenError } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { aqmoneyErrorMessage } from "./error-message.ts";

describe("AqMoney error messages", () => {
  it("names the refusals", () => {
    for (const [code, message] of [
      ["account_not_empty", m.import_error_not_empty()],
      ["zenmoney_token_rejected", m.auth_error_token()],
      ["zenmoney_unavailable", m.import_error_unavailable()],
      ["wrong_credentials", m.move_error_credentials()],
      ["unauthorized", m.account_error_key()],
      ["what is this", m.aqmoney_error_server()],
    ] as const) {
      expect(aqmoneyErrorMessage(new AqMoneyError(code))).toBe(message);
    }
    expect(
      aqmoneyErrorMessage(new AqMoneyError("unknown_instrument", { codes: ["BTC", "XAU"] })),
    ).toBe(m.import_error_currency({ codes: "BTC, XAU" }));
    // what a first sync makes of a key that opens nothing
    expect(aqmoneyErrorMessage(new InvalidTokenError(new ZenMoneyError(401, null)))).toBe(
      m.account_error_key(),
    );
  });

  it("reports an unreachable server as such", () => {
    expect(aqmoneyErrorMessage(new TypeError("Failed to fetch"))).toBe(m.aqmoney_error_network());
    expect(aqmoneyErrorMessage(new ZenMoneyError(503, "oops"))).toBe(m.aqmoney_error_server());
  });
});
