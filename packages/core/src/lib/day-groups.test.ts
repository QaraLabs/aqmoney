import { expect, it } from "vite-plus/test";

import { money } from "#/lib/money.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { groupByDay } from "./day-groups.ts";

it("groups newest first by day, with each day's spending and earnings apart from transfers", () => {
  const d = demoDiff(new Date(2026, 10, 18));
  const context = {
    currency: demoIds.instrument.KZT,
    rates: new Map((d.instrument ?? []).map((i) => [i.id, i])),
    accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  };
  // as the transactions query returns them: not deleted, newest first
  const list = (d.transaction ?? [])
    .filter((t) => !t.deleted)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
  const groups = groupByDay(list, context);
  expect(groups.map((g) => g.date)).toEqual([...new Set(list.map((t) => t.date))]);
  expect(groups.flatMap((g) => g.transactions)).toEqual(list);
  // today in the demo: one 5 320 ₸ grocery expense, nothing earned
  expect(groups[0]?.expenses.money).toEqual(money(5320, demoIds.instrument.KZT));
  expect(groups[0]?.income.money).toEqual(money(0, demoIds.instrument.KZT));
});
