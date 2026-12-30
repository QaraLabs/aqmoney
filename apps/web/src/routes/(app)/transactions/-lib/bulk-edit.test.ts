import { expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { bulkEdit } from "./bulk-edit.ts";

const d = demoDiff(new Date(2026, 10, 18));
const base = d.transaction?.[0];
const merchant = d.merchant?.[0];
if (!base || !merchant) {
  throw new Error("fixture changed");
}
const { card, wallet } = demoIds.account;

const row = (change: Partial<Transaction>): Transaction => ({
  ...base,
  incomeAccount: card,
  outcomeAccount: card,
  tag: [demoIds.tag.fuel],
  merchant: null,
  payee: "Lukoil",
  ...change,
});

it("sets the category and the payee on income and expenses, and leaves transfers out", () => {
  const expense = row({ id: "a" });
  const transfer = row({ id: "b", incomeAccount: wallet });
  const saved = bulkEdit([expense, transfer], {
    category: demoIds.tag.groceries,
    merchant,
  });
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({
    id: "a",
    tag: [demoIds.tag.groceries],
    merchant: merchant.id,
    payee: merchant.title,
  });
});

it("keeps what was not asked to change", () => {
  const [saved] = bulkEdit([row({ id: "a" })], { category: demoIds.tag.groceries });
  expect(saved).toMatchObject({ merchant: null, payee: "Lukoil" });
});
