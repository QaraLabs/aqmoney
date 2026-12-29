import { describe, expect, it } from "vite-plus/test";

import { money } from "@aqmoney/core/lib/money.ts";
import { demoDiff, demoIds } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";

import { loanProgress } from "./loans";

const d = demoDiff(new Date(2026, 10, 18));
const KZT = demoIds.instrument.KZT;
const accounts = d.account ?? [];
const transactions = d.transaction ?? [];
const [template] = d.reminderMarker ?? [];
if (!template) {
  throw new Error("no marker in the demo");
}
const loanId = demoIds.account.loan;
const payment = (id: string, date: string, state: string) => ({
  ...template,
  id,
  date,
  state,
  outcomeAccount: demoIds.account.card,
  incomeAccount: loanId,
  outcome: 55_000,
  income: 55_000,
  incomeInstrument: KZT,
  outcomeInstrument: KZT,
});

describe("loan progress", () => {
  it("counts transfers in as paid and the balance as left, leaving out archived loans", () => {
    const [loan, ...rest] = loanProgress(accounts, transactions, [], "2026-11-18");
    expect(rest).toEqual([]);
    expect(loan?.account.title).toBe("Renovation Loan");
    expect(loan?.paid).toEqual(money(330_000, KZT));
    expect(loan?.left).toEqual(money(270_000, KZT));
    expect(loan?.share).toBeCloseTo(330_000 / 600_000);
  });

  it("lists the payments still planned from today, by date", () => {
    const markers = [
      payment("a", "2027-01-20", "planned"),
      payment("b", "2026-12-20", "planned"),
      payment("c", "2026-10-20", "planned"),
      payment("d", "2026-11-20", "processed"),
    ];
    const [loan] = loanProgress(accounts, transactions, markers, "2026-11-18");
    expect(loan?.planned.map((p) => p.date)).toEqual(["2026-12-20", "2027-01-20"]);
    expect(loan?.planned[0]?.amount).toEqual(money(55_000, KZT));
  });
});
