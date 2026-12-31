import { expect, it } from "vite-plus/test";

import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import { buildRateTable } from "@aqmoney/core/lib/rates.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { demoDiff, demoIds } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { savingsRates } from "./savings-rate.ts";

const today = "2026-12-31";
const demo = demoDiff(new Date(2026, 11, 31));
const { KZT } = demoIds.instrument;
const [someone, planned, done] = [
  demo.account?.[0],
  demo.reminderMarker?.[0],
  demo.transaction?.[0],
];
if (!someone || !planned || !done) {
  throw new Error("Missing demo rows");
}
const deposit = (changes: Partial<Account> = {}): Account => ({
  ...someone,
  id: "deposit",
  type: "deposit",
  title: "Deposit",
  instrument: KZT,
  savings: true,
  archive: false,
  startBalance: 0,
  balance: 1000,
  percent: 12,
  startDate: "2026-06-01",
  endDateOffset: 12,
  endDateOffsetInterval: "month",
  ...changes,
});
const legs = (income: number) => ({
  incomeInstrument: KZT,
  outcomeInstrument: KZT,
  incomeAccount: "deposit",
  outcomeAccount: "deposit",
  income,
  outcome: 0,
  tag: ["interest"],
});
const interest = (date: string, income: number): ReminderMarker => ({
  ...planned,
  ...legs(income),
  id: date,
  date,
  state: "planned",
});
const received = (date: string, income: number, from = "deposit"): Transaction => ({
  ...done,
  ...legs(income),
  id: date,
  date,
  outcomeAccount: from,
  deleted: false,
  reminderMarker: null,
});
const ctx: AnalyticsContext = {
  monthStartDay: 1,
  accountsById: new Map(),
  tagsById: new Map(),
  merchantsById: new Map(),
  rates: buildRateTable({
    base: KZT,
    instruments: demo.instrument ?? [],
    days: [],
    maxAgeDays: 8,
    today,
  }),
};
const rates = (
  account: Account,
  markers: ReadonlyArray<ReminderMarker> = [],
  transactions: ReadonlyArray<Transaction> = [],
) =>
  savingsRates({
    accounts: [account],
    transactions,
    markers,
    ctx,
    interestTags: new Set(["interest"]),
    today,
    months: 6,
  }).map((rate) => Math.round(rate * 1000) / 1000);

it("takes the account's rate while its term runs", () => {
  expect(rates(deposit())).toEqual([0.01, 0.01, 0.01, 0.01, 0.01, 0.01]);
});

it("follows the interest planned, and goes on at its last rate", () => {
  const plan = [
    interest("2027-01-31", 10),
    interest("2027-02-28", 10.1),
    interest("2027-03-31", 8.16),
    interest("2027-04-30", 8.23),
  ];
  const found = rates(deposit(), plan);
  expect(found.slice(0, 4)).toEqual([0.01, 0.01, 0.008, 0.008]);
  expect(found[5]).toBeLessThan(0.01);
});

it("does not take a single payment for the whole term as a monthly one", () => {
  expect(rates(deposit(), [interest("2027-02-28", 120)])[5]).toBe(0.01);
});

it("goes by the interest really paid once the term is over", () => {
  const over = deposit({ startDate: "2025-09-30", balance: 1026.3 });
  const paid = [
    received("2026-09-01", 1000, "card"),
    received("2026-10-01", 10),
    received("2026-11-01", 8.1),
    received("2026-12-01", 8.2),
  ];
  expect(rates(over, [], paid)[0]).toBe(0.008);
  expect(rates(over)[0]).toBe(0.01);
});
