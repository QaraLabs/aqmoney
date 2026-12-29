import { describe, expect, it } from "vite-plus/test";

import { money, toUnits } from "#/lib/money.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";

import type { Debts } from "./panel.ts";
import { accountsReport } from "./report.ts";

const KZT = 1;
const USD = 2;

const rates = new Map([
  [KZT, { id: KZT, rate: 1, changed: 1_700_000_000 }],
  [USD, { id: USD, rate: 500, changed: 1_700_000_000 }],
]);

function account(overrides: Partial<Account> & Pick<Account, "id" | "balance">): Account {
  return {
    user: 1,
    changed: 1_700_000_000,
    instrument: KZT,
    type: "ccard",
    role: null,
    private: false,
    savings: false,
    title: overrides.id,
    inBalance: true,
    creditLimit: 0,
    startBalance: 0,
    company: null,
    archive: false,
    enableCorrection: false,
    balanceCorrectionType: "request",
    startDate: null,
    capitalization: null,
    percent: null,
    syncID: null,
    enableSMS: false,
    endDateOffset: null,
    endDateOffsetInterval: null,
    payoffStep: null,
    payoffInterval: null,
    ...overrides,
  };
}

const emptyDebts: Debts = {
  owedToMePeople: [],
  iOwePeople: [],
  owedToMe: money(2000, KZT),
  iOwe: money(500, KZT),
  rateDate: null,
};

describe("accountsReport", () => {
  it("separates in-balance accounts from all accounts and computes currency shares", () => {
    const accounts: Array<Account> = [
      account({ id: "card", balance: 1000, inBalance: true }),
      account({ id: "overdraft", balance: -200, inBalance: true }),
      account({ id: "usd-savings", balance: 4, instrument: USD, inBalance: false, savings: true }),
      account({ id: "loan", balance: -3000, type: "loan", inBalance: false }),
      account({ id: "archived", balance: 5000, inBalance: true, archive: true }),
      account({ id: "debt", balance: 1500, type: "debt", inBalance: false }),
    ];

    const report = accountsReport(accounts, emptyDebts, KZT, rates);

    expect(report.inBalance.positive.units).toBe(toUnits(1000));
    expect(report.inBalance.negative.units).toBe(toUnits(-200));
    expect(report.inBalance.net.units).toBe(toUnits(800));

    // Positive across all open non-debt accounts: 1000 KZT + 4 USD (2000 KZT) = 3000 KZT
    expect(report.allAccounts.positive.units).toBe(toUnits(3000));
    // Negative across all open non-debt accounts: -200 KZT + -3000 KZT = -3200 KZT
    expect(report.allAccounts.negative.units).toBe(toUnits(-3200));
    expect(report.allAccounts.net.units).toBe(toUnits(-200));

    expect(report.debts.owedToMe.units).toBe(toUnits(2000));
    expect(report.debts.iOwe.units).toBe(toUnits(500));
    expect(report.debts.net.units).toBe(toUnits(1500));

    expect(report.currencies).toHaveLength(2);
    expect(report.currencies[0]?.instrument).toBe(USD);
    expect(report.currencies[0]?.converted.units).toBe(toUnits(2000));
    expect(report.currencies[0]?.share).toBeCloseTo(2 / 3);
    expect(report.currencies[1]?.instrument).toBe(KZT);
    expect(report.currencies[1]?.share).toBeCloseTo(1 / 3);
  });
});
