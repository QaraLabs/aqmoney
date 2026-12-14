import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";

import { monthRange, monthSchema } from "./month.ts";
import { periodEnd } from "./period-end.ts";

const d = demoDiff(new Date(2026, 10, 18));
const accounts = d.account ?? [];
const rates = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const [planned] = d.reminderMarker ?? [];
if (!planned) throw new Error("fixture changed");
const { KZT } = demoIds.instrument;
const A = demoIds.account;
// a month that starts on the 25th: 25 Nov – 24 Dec
const PERIOD = monthRange(monthSchema.parse("2026-11"), 25);

const marker = (
  from: string,
  to: string,
  amount: number,
  more: Partial<ReminderMarker> = {},
): ReminderMarker => ({
  ...planned,
  outcomeAccount: from,
  incomeAccount: to,
  outcomeInstrument: KZT,
  incomeInstrument: KZT,
  outcome: amount,
  income: from === to ? 0 : amount,
  date: "2026-12-10",
  state: "planned",
  ...more,
});
const end = (markers: ReminderMarker[]) => periodEnd(accounts, markers, PERIOD, KZT, rates);
const plannedUnits = (markers: ReminderMarker[]) => {
  const result = end(markers);
  return (result.free.units - result.now.money.units) / 10_000;
};

describe("the balance projected at the end of the period", () => {
  it("is the in-balance balance when nothing is planned", () => {
    const result = end([]);
    expect(result.free).toEqual(result.now.money);
    expect(result.now.money.units).toBeGreaterThan(0);
  });

  it("takes a planned expense away and adds planned income", () => {
    expect(plannedUnits([marker(A.card, A.card, 1000)])).toBe(-1000);
    expect(plannedUnits([marker(A.card, A.card, 500, { outcome: 0, income: 500 })])).toBe(500);
    const result = end([marker(A.card, A.card, 1000)]);
    expect(result.free.units).toBe(result.now.money.units - 1000 * 10_000);
  });

  it("counts a transfer only when money leaves or joins the balance", () => {
    // card and wallet are both in balance: nothing changes
    expect(plannedUnits([marker(A.card, A.wallet, 1000)])).toBe(0);
    // the deposit is out of balance: what goes there is gone, what comes back is there
    expect(plannedUnits([marker(A.card, A.deposit, 1000)])).toBe(-1000);
    expect(plannedUnits([marker(A.deposit, A.card, 1000)])).toBe(1000);
  });

  it("says what it is made of, and the parts add up", () => {
    const result = end([
      marker(A.card, A.card, 700, { outcome: 0, income: 700 }),
      marker(A.card, A.card, 300),
      marker(A.card, A.deposit, 200),
      marker(A.deposit, A.card, 50),
      // worth a little more there than here at today's rate: still the same money
      marker(A.card, A.wallet, 400, { income: 410 }),
    ]);
    expect(result.income.units).toBe(700 * 10_000);
    expect(result.expenses.units).toBe(-300 * 10_000);
    expect(result.transfers.units).toBe(-150 * 10_000);
    expect(result.free.units).toBe(result.now.money.units + 250 * 10_000);
    expect(result.accounts.every((a) => a.inBalance && !a.archive)).toBe(true);
  });

  it("keeps to the period by its start day, and to operations still planned", () => {
    expect(
      plannedUnits([
        marker(A.card, A.card, 1, { state: "processed" }),
        marker(A.card, A.card, 2, { state: "deleted" }),
        // the day the next period opens
        marker(A.card, A.card, 4, { date: "2026-12-25" }),
        // the last day of the period before
        marker(A.card, A.card, 8, { date: "2026-11-24" }),
        // the period's first and last days
        marker(A.card, A.card, 16, { date: "2026-11-25" }),
        marker(A.card, A.card, 32, { date: "2026-12-24" }),
      ]),
    ).toBe(-48);
  });
});
