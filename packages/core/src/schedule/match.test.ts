import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { linkCandidates } from "./match.ts";

const d = demoDiff(new Date(2026, 10, 18));
const context = { accountsById: new Map((d.account ?? []).map((a) => [a.id, a])) };
const marker = d.reminderMarker?.find((mk) => mk.id === demoIds.marker.gym);
const row = d.transaction?.find((t) => t.comment === "Dinner in Prague");
if (!marker || !row) {
  throw new Error("fixture changed");
}
const plan = { ...marker, date: "2026-11-10", payee: "Gym", merchant: null };
const payment = (id: string, more: Partial<Transaction>): Transaction => ({
  ...row,
  outcome: plan.outcome,
  outcomeInstrument: plan.outcomeInstrument,
  outcomeAccount: plan.outcomeAccount,
  incomeAccount: plan.incomeAccount,
  income: 0,
  id,
  date: plan.date,
  tag: plan.tag,
  payee: null,
  merchant: null,
  reminderMarker: null,
  ...more,
});
const ids = (list: ReadonlyArray<Transaction>) => list.map((t) => t.id);

describe("linkCandidates", () => {
  it("offers the payment closest in amount, day and payee first, and the rest as they came", () => {
    const { likely, others } = linkCandidates(
      plan,
      [
        payment("other sum", { date: "2026-11-30", outcome: plan.outcome * 5, tag: null }),
        payment("a day late", { date: "2026-11-11", outcome: plan.outcome * 1.1 }),
        payment("same", { payee: "Gym" }),
        payment("long ago", { date: "2025-01-10", tag: null }),
      ],
      context,
    );
    expect(ids(likely)).toEqual(["same", "a day late"]);
    expect(ids(others)).toEqual(["other sum", "long ago"]);
  });

  it("leaves out another kind, and what is linked or deleted already", () => {
    const { likely, others } = linkCandidates(
      plan,
      [
        payment("linked", { reminderMarker: "another" }),
        payment("deleted", { deleted: true }),
        payment("income", { income: plan.outcome, outcome: 0 }),
      ],
      context,
    );
    expect([...likely, ...others]).toEqual([]);
  });
});
