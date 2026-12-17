import { describe, expect, it } from "vite-plus/test";

import { bankLogoUrl, namedBankLogo } from "./bank-logo";

describe("bankLogoUrl", () => {
  it("finds the logo of the institution with a company id", () => {
    expect(bankLogoUrl(4624)).toMatch(/\.svg/);
    expect(bankLogoUrl(15395)).toMatch(/\.svg/);
  });

  it("has no logo for an unknown company or an account without one", () => {
    expect(bankLogoUrl(9001)).toBeUndefined();
    expect(bankLogoUrl(null)).toBeUndefined();
  });
});

describe("namedBankLogo", () => {
  it("finds the Kazakh Freedom logo for a manually named account", () => {
    expect(bankLogoUrl(namedBankLogo("Freedom — Копилка"))).toMatch(/\.svg/);
    expect(namedBankLogo("Freedom — Копилка")).toBe(15492);
  });

  it("requires an explicit bank prefix", () => {
    expect(namedBankLogo("Freedom Копилка")).toBeNull();
    expect(namedBankLogo("Savings — Freedom")).toBeNull();
  });
});
