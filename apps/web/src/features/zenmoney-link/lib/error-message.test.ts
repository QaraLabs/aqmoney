import { describe, expect, it } from "vite-plus/test";

import { AqMoneyError } from "#/shared/api/aqmoney/account.ts";
import { ZenMoneyError } from "#/shared/api/zenmoney/client.ts";
import { InvalidTokenError } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { mirrorErrorMessage, zenmoneySyncErrorMessage } from "./error-message.ts";

const refused = (status: number, body: unknown) => new AqMoneyError(status, body);

describe("sync with ZenMoney errors", () => {
  it("names every refusal the server gives", () => {
    const say = (status: number, body: unknown) =>
      zenmoneySyncErrorMessage(refused(status, body), false);
    expect(say(409, { error: "not_linked" })).toBe(m.zsync_error_not_linked());
    expect(say(422, { error: "zenmoney_token_rejected" })).toBe(m.auth_error_token());
    expect(say(422, { error: "zenmoney_rejected", message: "bad tag" })).toBe(
      m.zsync_error_rejected({ detail: "bad tag" }),
    );
    expect(say(422, { error: "invalid_zenmoney_data", message: "account.id" })).toBe(
      m.zsync_error_data({ detail: "account.id" }),
    );
    expect(say(502, { error: "zenmoney_unavailable" })).toBe(m.zsync_error_unavailable());
    expect(say(413, { error: "zenmoney_account_too_large" })).toBe(m.zsync_error_too_large());
    // a 401 is the AqMoney sign-in, whatever its body
    expect(say(401, null)).toBe(m.import_error_signed_out());
    expect(say(500, "oops")).toBe(m.aqmoney_error_server());
  });

  it("says where a rejected token came from", () => {
    const rejected = refused(422, { error: "zenmoney_token_rejected" });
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
