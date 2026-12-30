import { describe, expect, it } from "vite-plus/test";

import { AqMoneyError } from "@aqmoney/core/shared/api/aqmoney/account.ts";

import { memberErrorMessage } from "./error-message.ts";

describe("memberErrorMessage", () => {
  it("tells a taken email from a short password and from a refusal of a member", () => {
    const taken = memberErrorMessage(
      new AqMoneyError(400, {
        error: "sign_up_refused",
        code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
      }),
    );
    const short = memberErrorMessage(
      new AqMoneyError(400, { error: "sign_up_refused", code: "PASSWORD_TOO_SHORT" }),
    );
    const member = memberErrorMessage(new AqMoneyError(403, { error: "main_user_only" }));
    expect(new Set([taken, short, member]).size).toBe(3);
    expect(memberErrorMessage(new Error("offline"))).not.toBe(taken);
  });
});
