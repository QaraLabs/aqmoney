import { expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { mergeTransactions } from "./merge.ts";

const d = demoDiff(new Date(2026, 10, 18));
const base = d.transaction?.[0];
if (!base) {
  throw new Error("fixture changed");
}
const { KZT, EUR } = demoIds.instrument;
const { card, wallet } = demoIds.account;

let next = 0;
const row = (change: Partial<Transaction>): Transaction => ({
  ...base,
  id: `t${++next}`,
  deleted: false,
  incomeAccount: card,
  outcomeAccount: card,
  incomeInstrument: KZT,
  outcomeInstrument: KZT,
  income: 0,
  outcome: 0,
  tag: null,
  merchant: null,
  payee: null,
  comment: null,
  qrCode: null,
  opIncome: null,
  opIncomeInstrument: null,
  opOutcome: null,
  opOutcomeInstrument: null,
  ...change,
});

it("nets a purchase and its change into one expense on the purchase, and deletes the rest", () => {
  const fuel = row({ outcome: 3000, tag: [demoIds.tag.fuel], payee: "Lukoil", comment: "Fuel" });
  const change = row({ income: 120, comment: "Change to the card" });
  const result = mergeTransactions([change, fuel]);
  if (!result.ok) {
    throw new Error(result.problem);
  }
  expect(result.kind).toBe("expense");
  expect(result.merged).toMatchObject({
    id: fuel.id,
    outcome: 2880,
    income: 0,
    tag: [demoIds.tag.fuel],
    payee: "Lukoil",
    comment: "Fuel",
  });
  expect(result.rows.map((t) => [t.id, t.deleted])).toEqual([
    [fuel.id, false],
    [change.id, true],
  ]);
});

it("keeps the largest row on the winning side and fills what it lacks from the others", () => {
  const small = row({ outcome: 500, tag: [demoIds.tag.cafe], merchant: "m1", qrCode: "qr" });
  const large = row({ outcome: 1500 });
  const result = mergeTransactions([small, large]);
  if (!result.ok) {
    throw new Error(result.problem);
  }
  expect(result.merged).toMatchObject({
    id: large.id,
    outcome: 2000,
    tag: [demoIds.tag.cafe],
    merchant: "m1",
    qrCode: "qr",
  });
});

it("turns into income when the income is larger", () => {
  const result = mergeTransactions([row({ outcome: 100 }), row({ income: 400 })]);
  if (!result.ok) {
    throw new Error(result.problem);
  }
  expect(result.kind).toBe("income");
  expect(result.merged).toMatchObject({ income: 300, outcome: 0 });
});

it("keeps the original currency only when every row has the same one", () => {
  const eur = (outcome: number, op: number) =>
    row({ outcome, opOutcome: op, opOutcomeInstrument: EUR });
  const same = mergeTransactions([eur(5000, 10), eur(2500, 5)]);
  if (!same.ok) {
    throw new Error(same.problem);
  }
  expect(same.merged).toMatchObject({ outcome: 7500, opOutcome: 15, opOutcomeInstrument: EUR });

  const mixed = mergeTransactions([eur(5000, 10), row({ outcome: 2500 })]);
  if (!mixed.ok) {
    throw new Error(mixed.problem);
  }
  expect(mixed.merged).toMatchObject({ opOutcome: null, opOutcomeInstrument: null });
});

it("refuses transfers, two accounts, and amounts that cancel out", () => {
  const transfer = row({ outcomeAccount: wallet, outcome: 100, income: 100 });
  expect(mergeTransactions([row({ outcome: 1 }), transfer])).toEqual({
    ok: false,
    problem: "not-income-or-expense",
  });
  const elsewhere = row({ incomeAccount: wallet, outcomeAccount: wallet, outcome: 1 });
  expect(mergeTransactions([row({ outcome: 1 }), elsewhere])).toEqual({
    ok: false,
    problem: "different-accounts",
  });
  expect(mergeTransactions([row({ outcome: 50 }), row({ income: 50 })])).toEqual({
    ok: false,
    problem: "nets-to-zero",
  });
});
