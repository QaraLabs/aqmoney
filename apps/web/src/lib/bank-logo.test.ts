import { describe, expect, it } from "vite-plus/test";

import { bankLogoUrl, namedBankLogo } from "./bank-logo";

describe("bankLogoUrl", () => {
  it("finds the logo of the institution with a company id", () => {
    expect(bankLogoUrl(4624)).toMatch(/\.svg/);
    expect(bankLogoUrl(15_395)).toMatch(/\.svg/);
  });

  it("has no logo for an unknown company or an account without one", () => {
    expect(bankLogoUrl(9001)).toBeUndefined();
    expect(bankLogoUrl(null)).toBeUndefined();
  });
});

describe("namedBankLogo", () => {
  it("finds the Kazakh Freedom logo for a manually named account", () => {
    expect(bankLogoUrl(namedBankLogo("Freedom — Копилка", "deposit"))).toMatch(/\.svg/);
    expect(namedBankLogo("Freedom — Копилка", "deposit")).toBe(15_492);
  });

  it("recognizes Freedom's deposit product on a deposit account", () => {
    expect(namedBankLogo('Депозит "Копилка"', "deposit")).toBe(15_492);
    expect(namedBankLogo("Депозит «Копилка»", "deposit")).toBe(15_492);
    expect(namedBankLogo('Депозит "Копилка"', "ccard")).toBeNull();
  });

  it("requires an explicit bank prefix", () => {
    expect(namedBankLogo("Freedom Копилка", "deposit")).toBeNull();
    expect(namedBankLogo("Savings — Freedom", "deposit")).toBeNull();
  });
});
