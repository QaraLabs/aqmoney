import { describe, expect, it } from "vite-plus/test";

import { toUnits } from "#/lib/money.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { accountBalance } from "#/shared/api/zenmoney/source.ts";

import { adjustmentTo, parseBalance, withBalance } from "./set-balance.ts";

const d = demoDiff(new Date(2026, 10, 18));
const wallet = d.account?.find((a) => a.id === demoIds.account.wallet);
if (!wallet) {
  throw new Error("fixture changed");
}
const rows = d.transaction ?? [];
const account = { ...wallet, balance: accountBalance(wallet, rows) };
const details = { user: account.user, date: "2026-11-18", category: "", comment: "adjustment" };

describe("setting an account's balance", () => {
  it("reads negative amounts and arithmetic", () => {
    expect(parseBalance("-1 200,5")).toBe(toUnits(-1200.5));
    expect(parseBalance("−500+100")).toBe(toUnits(-400));
    expect(parseBalance("100+20")).toBe(toUnits(120));
    expect(parseBalance("abc")).toBeNull();
  });

  it.each([123_456.78, -50.25, 0])("reaches %d with or without a transaction", (target) => {
    const units = toUnits(target);
    expect(accountBalance(withBalance(account, units), rows)).toBe(target);
    expect(accountBalance(account, [...rows, adjustmentTo(account, units, details)])).toBe(target);
  });
});
