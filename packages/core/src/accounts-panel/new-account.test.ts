import { describe, expect, it } from "vite-plus/test";

import { UNDATED } from "#/lib/ledger.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { createReplica } from "#/shared/api/zenmoney/replica.ts";
import { rowParsers } from "#/shared/api/zenmoney/schema.ts";
import { fixtureSource } from "#/shared/api/zenmoney/source.ts";

import { newAccountRows, newAccountValues, withType } from "./new-account.ts";
import type { NewAccountValues } from "./new-account.ts";

const { KZT } = demoIds.instrument;
const blank = newAccountValues(KZT, "2026-11-18");
const context = { user: 1, title: "Card", id: "90000000-0000-4000-8000-000000000001" };

function rowsOf(values: NewAccountValues) {
  const rows = newAccountRows(values, context);
  if (rows.problems) {
    throw new Error(JSON.stringify(rows.problems));
  }
  return rows;
}

/** Saved into the demo, as the account reads after the server answered. */
async function saved(values: NewAccountValues) {
  const replica = createReplica(fixtureSource(demoDiff(new Date(2026, 10, 18))));
  await replica.sync();
  const { account, transaction } = rowsOf(values);
  await replica.save({ account: [account], ...(transaction && { transaction: [transaction] }) });
  return replica.collections.account.get(account.id);
}

describe("newAccountRows", () => {
  it("makes a card that holds what was typed, with no transaction", async () => {
    const values = {
      ...blank,
      title: " Travel ",
      company: 4,
      balance: "-1 200,50",
      digits: "4821",
      creditLimit: "300000",
    };
    const { account, transaction } = rowsOf(values);
    expect(transaction).toBeUndefined();
    expect(rowParsers.account(account)).toMatchObject({
      type: "ccard",
      title: "Travel",
      company: 4,
      syncID: ["4821"],
      startBalance: -1200.5,
      creditLimit: 300_000,
      inBalance: true,
    });
    expect((await saved(values))?.balance).toBe(-1200.5);
  });

  it("names an account left without a name, and keeps no bank or number on cash", () => {
    const { account } = rowsOf({ ...withType(blank, "cash"), company: 4, digits: "4821" });
    expect(account).toMatchObject({ title: "Card", company: null, syncID: null, startBalance: 0 });
  });

  it("keeps what a deposit holds on a row of no day, apart from what it was opened with", async () => {
    const values = {
      ...withType(blank, "deposit"),
      balance: "550000",
      opening: "500000",
      term: "12",
      rate: "14,5",
      payout: "quarter" as const,
    };
    const { account, transaction } = rowsOf(values);
    expect(rowParsers.account(account)).toMatchObject({
      startBalance: 500_000,
      percent: 14.5,
      startDate: "2026-11-18",
      endDateOffset: 12,
      endDateOffsetInterval: "month",
      payoffStep: 3,
      payoffInterval: "month",
      capitalization: true,
      inBalance: false,
    });
    expect(accountGroup(account)).toBe("savings");
    expect(transaction).toMatchObject({ date: UNDATED, income: 550_000, outcome: 0 });
    expect((await saved(values))?.balance).toBe(550_000);
  });

  it("owes what is left of a loan, typed with or without a minus", async () => {
    const values = { ...withType(blank, "loan"), balance: "400000", term: "24", equal: false };
    const { account } = rowsOf(values);
    expect(account).toMatchObject({ startBalance: 400_000, percent: 0, capitalization: false });
    expect((await saved(values))?.balance).toBe(-400_000);
    expect((await saved({ ...values, balance: "-400000" }))?.balance).toBe(-400_000);
  });

  it("says what is wrong, and only about what is asked", () => {
    const wrong = { ...blank, balance: "abc", digits: "12", creditLimit: "x", term: "1.5" };
    expect(Object.keys(newAccountRows(wrong, context).problems ?? {})).toEqual([
      "balance",
      "creditLimit",
      "digits",
    ]);
    const deposit = { ...withType(blank, "deposit"), term: "1.5", rate: "100" };
    expect(Object.keys(newAccountRows(deposit, context).problems ?? {})).toEqual([
      "balance",
      "term",
      "rate",
    ]);
  });
});

it("leaves what is put away or owed out of the balance until the reader says otherwise", () => {
  const loan = withType(blank, "loan");
  expect(loan.inBalance).toBe(false);
  expect(withType({ ...loan, inBalance: true }, "deposit").inBalance).toBe(true);
  expect(withType(loan, "cash").inBalance).toBe(true);
});
