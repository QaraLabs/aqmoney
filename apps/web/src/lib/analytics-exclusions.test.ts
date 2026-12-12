import { describe, expect, it } from "vite-plus/test";

import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { exclusionCount, filterAnalyticsTransactions } from "./analytics-exclusions.ts";

function tag(id: string, parent: string | null = null): Tag {
  return {
    id,
    user: 1,
    changed: 1,
    title: id,
    parent,
    icon: null,
    picture: null,
    color: null,
    showIncome: true,
    showOutcome: true,
    budgetIncome: true,
    budgetOutcome: true,
    required: null,
    archive: false,
    staticId: null,
  };
}

function tx(id: string, overrides: Partial<Transaction> = {}): Transaction {
  return {
    id,
    user: 1,
    changed: 1,
    created: 1,
    date: "2026-12-01",
    deleted: false,
    viewed: true,
    hold: null,
    income: 0,
    incomeInstrument: 1,
    incomeAccount: "card-1",
    outcome: 100,
    outcomeInstrument: 1,
    outcomeAccount: "card-1",
    opIncome: null,
    opIncomeInstrument: null,
    opOutcome: null,
    opOutcomeInstrument: null,
    tag: null,
    merchant: null,
    payee: null,
    originalPayee: null,
    comment: null,
    latitude: null,
    longitude: null,
    reminderMarker: null,
    incomeBankID: null,
    outcomeBankID: null,
    qrCode: null,
    source: null,
    ...overrides,
  };
}

describe("filterAnalyticsTransactions", () => {
  const food = tag("food");
  const cafes = tag("cafes", "food");
  const work = tag("work");
  const tagsById = new Map([food, cafes, work].map((t) => [t.id, t]));

  it("excludes transactions matching excluded accounts or categories (including children)", () => {
    const rows = [
      tx("t1", { outcomeAccount: "card-1", incomeAccount: "card-1", tag: ["cafes"] }),
      tx("t2", { outcomeAccount: "card-2", incomeAccount: "card-2", tag: ["work"] }),
      tx("t3", { outcomeAccount: "card-1", incomeAccount: "card-1", tag: ["work"] }),
    ];

    const filtered = filterAnalyticsTransactions(
      rows,
      { accounts: ["card-2"], categories: ["food"] },
      tagsById,
    );

    expect(filtered.map((r) => r.id)).toEqual(["t3"]);
    expect(exclusionCount({ accounts: ["card-2"], categories: ["food"] })).toBe(2);
  });
});
