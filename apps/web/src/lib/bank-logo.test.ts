import { describe, expect, it } from "vite-plus/test";

import { bankLogoUrl } from "./bank-logo";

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
