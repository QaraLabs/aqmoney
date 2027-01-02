import { describe, expect, it } from "vite-plus/test";

import { AqMoneyError } from "#/shared/api/aqmoney/account.ts";
import { ZenMoneyError } from "#/shared/api/zenmoney/client.ts";
import { InvalidTokenError } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { mirrorErrorMessage, zenmoneySyncErrorMessage } from "./error-message.ts";

const refused = (code: string) => new AqMoneyError(code);

const say = (code: string) => zenmoneySyncErrorMessage(refused(code), false);

describe("sync with ZenMoney errors", () => {
  it("names every refusal the server gives", () => {
    expect(say("not_linked")).toBe(m.zsync_error_not_linked());
    expect(say("zenmoney_token_rejected")).toBe(m.auth_error_token());
    expect(say("zenmoney_rejected")).toBe(m.zsync_error_rejected());
    expect(say("invalid_zenmoney_data")).toBe(m.zsync_error_data());
    expect(say("zenmoney_unavailable")).toBe(m.zsync_error_unavailable());
    expect(say("zenmoney_account_too_large")).toBe(m.zsync_error_too_large());
    expect(say("unauthorized")).toBe(m.import_error_signed_out());
    expect(say("unexpected_answer")).toBe(m.aqmoney_error_server());
  });

  it("says where a rejected token came from", () => {
    const rejected = refused("zenmoney_token_rejected");
    expect(zenmoneySyncErrorMessage(rejected, true)).toBe(m.zsync_error_stored_token());
  });

  it("reports an unreachable server as such", () => {
    expect(zenmoneySyncErrorMessage(new TypeError("Failed to fetch"), false)).toBe(
      m.aqmoney_error_network(),
    );
  });
});

describe("turning on writing to ZenMoney, errors", () => {
  it("tells a refused token from ZenMoney being down", () => {
    expect(mirrorErrorMessage(new InvalidTokenError(null))).toBe(m.auth_error_token());
    expect(mirrorErrorMessage(new ZenMoneyError(500, null))).toBe(m.auth_error_server());
    expect(mirrorErrorMessage(new TypeError("Failed to fetch"))).toBe(m.auth_error_network());
  });
});
