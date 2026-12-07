import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { groupWithPlanned, plannedIn } from "./planned.ts";
import { transactionOf } from "#/lib/schedule.ts";

const d = demoDiff(new Date(2026, 10, 18));
const today = "2026-11-18";
const context = {
  currency: demoIds.instrument.KZT,
  rates: new Map((d.instrument ?? []).map((i) => [i.id, i])),
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
};
const baseMarker = d.reminderMarker?.find((mk) => mk.id === demoIds.marker.rent2);
const baseTransaction = d.transaction?.[0];
if (!baseMarker || !baseTransaction) throw new Error("fixture changed");

const marker = (id: string, date: string, more: Partial<ReminderMarker> = {}): ReminderMarker => ({
  ...baseMarker,
  id,
  date,
  state: "planned",
  incomeAccount: demoIds.account.card,
  outcomeAccount: demoIds.account.card,
  income: 0,
  outcome: 1000,
  incomeInstrument: demoIds.instrument.KZT,
  outcomeInstrument: demoIds.instrument.KZT,
  ...more,
});
const expense = (id: string, date: string, outcome: number): Transaction => ({
  ...baseTransaction,
  id,
  date,
  deleted: false,
  incomeAccount: demoIds.account.card,
  outcomeAccount: demoIds.account.card,
  income: 0,
  outcome,
  incomeInstrument: demoIds.instrument.KZT,
  outcomeInstrument: demoIds.instrument.KZT,
  tag: null,
});

const markers = [
  marker("long-missed", "2025-03-01"),
  marker("missed", "2026-11-10"),
  marker("skipped", "2026-11-12", { state: "deleted" }),
  marker("today", today),
  marker("soon", "2026-12-01"),
  marker("later", "2027-02-01"),
  marker("wallet", "2026-11-20", {
    incomeAccount: demoIds.account.wallet,
    outcomeAccount: demoIds.account.wallet,
  }),
];
const ids = (list: readonly ReminderMarker[]) => list.map((mk) => mk.id);

const all = { from: "2025-01-01", to: "2026-11-19" };

describe("plannedIn", () => {
  it("lists what is due by today, missed or not, and nothing ahead", () => {
    const shown = plannedIn(markers, {
      tab: undefined,
      range: all,
      all: true,
      today,
      account: undefined,
    });
    expect(ids(shown)).toEqual(["long-missed", "missed", "today"]);
  });

  it("lists every one from today on as upcoming, and those before as missed", () => {
    const options = { range: all, all: true, today, account: undefined };
    expect(ids(plannedIn(markers, { ...options, tab: "upcoming" }))).toEqual([
      "today",
      "soon",
      "later",
      "wallet",
    ]);
    expect(ids(plannedIn(markers, { ...options, tab: "missed" }))).toEqual([
      "long-missed",
      "missed",
    ]);
  });

  it("lists what is to come past the end of a period that runs to today", () => {
    const thisMonth = { from: "2026-11-01", to: "2026-11-19" };
    const shown = plannedIn(markers, {
      tab: "upcoming",
      range: thisMonth,
      all: false,
      today,
      account: demoIds.account.card,
    });
    expect(ids(shown)).toEqual(["today", "soon", "later"]);
  });

  it("keeps them to a period's dates and an account", () => {
    const month = { from: "2026-11-01", to: "2026-12-01" };
    const options = { range: month, all: false, today, account: demoIds.account.card };
    expect(ids(plannedIn(markers, { ...options, tab: undefined }))).toEqual(["missed", "today"]);
    expect(ids(plannedIn(markers, { ...options, tab: "upcoming" }))).toEqual(["today"]);
    expect(ids(plannedIn(markers, { ...options, account: undefined, tab: "upcoming" }))).toEqual([
      "today",
      "wallet",
    ]);
  });
});

describe("groupWithPlanned", () => {
  it("puts the planned first in their day and counts only what was recorded", () => {
    const planned = [marker("today", today), marker("missed", "2026-11-10")].map((mk) =>
      transactionOf(mk, mk.date),
    );
    const groups = groupWithPlanned(
      [expense("a", today, 300), expense("b", "2026-11-10", 200)],
      planned,
      context,
    );
    expect(groups.map((g) => [g.date, g.transactions.map((t) => t.id)])).toEqual([
      [today, ["today", "a"]],
      ["2026-11-10", ["missed", "b"]],
    ]);
    expect(groups.map((g) => g.expenses.money.units)).toEqual([3_000_000, 2_000_000]);
  });
});
