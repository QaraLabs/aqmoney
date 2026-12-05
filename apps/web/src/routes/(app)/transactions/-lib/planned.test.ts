import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { groupWithPlanned, plannedIn } from "./planned.ts";
import { transactionOf } from "./schedule.ts";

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

describe("plannedIn", () => {
  it("lists every missed one and a month ahead over all time", () => {
    const shown = plannedIn(markers, {
      range: { from: "2025-01-01", to: "2026-11-19" },
      all: true,
      today,
      account: undefined,
    });
    expect(ids(shown)).toEqual(["long-missed", "missed", "today", "soon", "wallet"]);
  });

  it("keeps the missed ones to a preset's dates and still looks a month ahead", () => {
    const shown = plannedIn(markers, {
      range: { from: "2026-10-19", to: "2026-11-19" },
      all: false,
      today,
      account: demoIds.account.card,
    });
    expect(ids(shown)).toEqual(["missed", "today", "soon"]);
  });

  it("looks only as far ahead as a picked period runs", () => {
    const month = { from: "2026-11-01", to: "2026-12-01" };
    expect(
      ids(plannedIn(markers, { range: month, all: false, today, account: undefined })),
    ).toEqual(["missed", "today", "wallet"]);
    const past = { from: "2026-10-01", to: "2026-11-01" };
    expect(plannedIn(markers, { range: past, all: false, today, account: undefined })).toEqual([]);
  });
});

describe("groupWithPlanned", () => {
  it("puts the planned first in their day and counts them only in days ahead", () => {
    const planned = [marker("missed", "2026-11-10"), marker("soon", "2026-12-01")].map((mk) =>
      transactionOf(mk, mk.date),
    );
    const groups = groupWithPlanned(
      [expense("a", today, 300), expense("b", "2026-11-10", 200)],
      planned,
      context,
      today,
    );
    expect(groups.map((g) => [g.date, g.transactions.map((t) => t.id)])).toEqual([
      ["2026-12-01", ["soon"]],
      [today, ["a"]],
      ["2026-11-10", ["missed", "b"]],
    ]);
    // the missed 1000 is left out of its day; the one ahead is all its day plans
    expect(groups.map((g) => g.expenses.money.units)).toEqual([10_000_000, 3_000_000, 2_000_000]);
  });
});
