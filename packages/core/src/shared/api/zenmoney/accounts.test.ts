// Which accounts the app lets a reader delete: only one no live transaction or plan names.
import { describe, expect, it } from "vite-plus/test";

import { accountInUse } from "./accounts.ts";
import { demoDiff } from "./fixture.ts";

const d = demoDiff(new Date(2026, 10, 18));
const transactions = d.transaction ?? [];
const reminders = d.reminder ?? [];
const collections = (transaction = transactions, reminder = reminders) => ({
  transaction,
  reminder,
});

describe("accountInUse", () => {
  it("is true for an account a transaction names and false for one nothing names", () => {
    const used = transactions.find((t) => !t.deleted)?.incomeAccount;
    if (!used) {
      throw new Error("fixture has transactions");
    }
    expect(accountInUse(collections(), used)).toBe(true);
    expect(accountInUse(collections(), "00000000-0000-4000-8000-0000000000ff")).toBe(false);
  });

  it("ignores deleted transactions but counts plans", () => {
    const [plan] = reminders;
    const [first] = transactions;
    if (!plan || !first) {
      throw new Error("fixture has a plan and a transaction");
    }
    const id = plan.incomeAccount;
    const deleted = [{ ...first, deleted: true, incomeAccount: id, outcomeAccount: id }];
    expect(accountInUse(collections(deleted, []), id)).toBe(false);
    expect(accountInUse(collections(deleted, [plan]), id)).toBe(true);
  });
});
