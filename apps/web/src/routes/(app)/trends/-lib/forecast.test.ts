import { describe, expect, it } from "vite-plus/test";

import { money } from "#/lib/money.ts";
import { monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { markerOf, transactionOf } from "#/lib/schedule.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { demoDiff } from "#/shared/api/zenmoney/fixture.ts";

import { forecastOf } from "./forecast.ts";

const KZT = 10543;
const TODAY = "2026-11-18";

function account(a: Partial<Account> & Pick<Account, "id" | "type">): Account {
  return {
    changed: 0,
    user: 1,
    role: null,
    company: null,
    title: a.id,
    syncID: null,
    instrument: KZT,
    balance: 0,
    startBalance: 0,
    creditLimit: 0,
    inBalance: true,
    savings: false,
    enableCorrection: false,
    enableSMS: false,
    archive: false,
    private: false,
    capitalization: null,
    percent: null,
    startDate: null,
    endDateOffset: null,
    endDateOffsetInterval: null,
    payoffStep: null,
    payoffInterval: null,
    ...a,
  };
}

// a plan paying 50 000 ₸ into the loan on the 20th of every month
const base = (demoDiff(new Date(2026, 10, 18)).reminder ?? [])[0];
if (!base) throw new Error("no demo reminder");
const payment = {
  ...base,
  incomeAccount: "loan",
  outcomeAccount: "card",
  incomeInstrument: KZT,
  income: 50_000,
  outcomeInstrument: KZT,
  outcome: 50_000,
  interval: "month",
  step: 1,
  points: [0],
  startDate: "2026-11-20",
  endDate: null,
};

const card = account({ id: "card", type: "ccard", balance: 100_000 });
const loan = account({ id: "loan", type: "loan", balance: -200_000 });

const rent = {
  ...payment,
  id: "rent",
  incomeAccount: "card",
  income: 0,
  merchant: null,
  payee: "Landlord",
};
const salary = { ...rent, id: "salary", payee: "Employer", income: 120_000, outcome: 0 };
const once = { ...rent, id: "trip", interval: null, outcome: 20_000, startDate: "2026-12-18" };
const USD = 1;
const rates = buildRateTable({
  base: KZT,
  instruments: [
    { id: USD, shortTitle: "USD", rate: 100, changed: 0 },
    { id: KZT, shortTitle: "KZT", rate: 0.2, changed: 0 },
  ],
  days: [{ date: "2026-10-10", rates: new Map([["usd", 1 / 450]]) }],
  maxAgeDays: 14,
  today: TODAY,
});

const context = (...accounts: Account[]) => ({
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  tagsById: new Map(),
  merchantsById: new Map(),
  monthStartDay: 1,
  rates,
});
const input = {
  ctx: context(card),
  transactions: [],
  reminders: [],
  markers: [],
  history: [monthSchema.parse("2026-10")],
  months: 12,
};
const income = transactionOf(salary, "2026-10-11");

describe("forecastOf", () => {
  it("can start from plans alone, but needs a plan or a complete month", () => {
    expect(forecastOf({ ...input, history: [] })).toBeNull();
    const f = forecastOf({ ...input, history: [], reminders: [once] });
    expect(f?.points[0]?.reach).toEqual(money(100_000, KZT));
    expect(f?.points.at(-1)?.reach).toEqual(money(80_000, KZT));
  });

  it("uses scheduled income and rent once, averages only the rest, and dates a one-off exactly once", () => {
    const f = forecastOf({
      ...input,
      history: [monthSchema.parse("2026-09"), ...input.history],
      reminders: [salary, rent, once],
      markers: [markerOf(salary, salary.startDate), markerOf(once, once.startDate)],
      transactions: [
        { ...income, income: 95_000, reminderMarker: "previous-salary" },
        transactionOf(rent, "2026-10-05"),
        transactionOf({ ...rent, payee: "Other shop", outcome: 10_000 }, "2026-10-09"),
        transactionOf({ ...rent, outcome: 2_000 }, "2026-10-10"),
      ],
      months: 2,
    });
    // 100 + 120 salary - 50 rent - 6 other (12 over two months) - 20 trip.
    expect(f?.points.map((p) => p.reach)).toEqual(
      [100_000, 144_000, 208_000].map((n) => money(n, KZT)),
    );
    expect(f?.monthlyChange).toEqual(money(54_000, KZT));
  });

  it("keeps extra charges even when the amount and payee match a monthly plan", () => {
    const extra = transactionOf(rent, "2026-10-26");
    const usual = transactionOf(rent, "2026-10-20");
    for (const reminderMarker of [null, "recorded"]) {
      const f = forecastOf({
        ...input,
        reminders: [rent],
        transactions: [extra, { ...usual, reminderMarker }],
      });
      expect(f?.points[1]?.reach).toEqual(money(0, KZT));
    }
  });

  it("honours moved, repriced, skipped and recorded dates and extends only through the rule's end", () => {
    const moved = markerOf(rent, "2026-12-19");
    const linked = markerOf(rent, "2027-02-20");
    const f = forecastOf({
      ...input,
      reminders: [{ ...rent, endDate: "2027-03-20" }],
      markers: [
        { ...markerOf(rent, rent.startDate), state: "deleted" },
        { ...moved, outcome: 30_000 },
        { ...markerOf(rent, "2026-12-20"), state: "processed" },
        { ...markerOf(rent, "2027-01-20"), state: "deleted" },
        linked,
      ],
      transactions: [transactionOf(linked, TODAY)],
      months: 6,
    });
    expect(f?.points.map((p) => p.reach)).toEqual(
      [100_000, 100_000, 70_000, 70_000, 70_000, 20_000, 20_000].map((n) => money(n, KZT)),
    );
  });

  it("keeps a rescheduled one-off out of its old slot, even when moved past the horizon", () => {
    const f = forecastOf({ ...input, reminders: [once], markers: [markerOf(once, "2028-01-01")] });
    expect(f?.points.at(-1)?.reach).toEqual(money(100_000, KZT));
  });

  it("applies overdue and due-today operations in the first step, leaving the opening point intact", () => {
    const f = forecastOf({
      ...input,
      ctx: context(card, loan),
      markers: [markerOf(payment, TODAY), markerOf(rent, "2026-11-10")],
    });
    expect(f?.points[0]).toEqual({
      date: TODAY,
      reach: money(100_000, KZT),
      debt: money(200_000, KZT),
    });
    expect(f?.points[1]).toEqual({
      date: "2026-12-18",
      reach: money(0, KZT),
      debt: money(150_000, KZT),
    });
    expect(f?.points.at(-1)?.reach).toEqual(money(0, KZT));
  });

  it("counts only transfers across the edge of balance and savings", () => {
    const dep = account({
      id: "dep",
      type: "deposit",
      savings: true,
      inBalance: false,
      balance: 120_000,
    });
    const off = account({ id: "off", type: "cash", inBalance: false });
    const f = forecastOf({
      ...input,
      ctx: context(card, dep, off),
      markers: [
        markerOf({ ...payment, incomeAccount: dep.id }, TODAY),
        markerOf({ ...payment, incomeAccount: off.id }, TODAY),
        markerOf(
          {
            ...payment,
            outcomeAccount: off.id,
            incomeAccount: card.id,
            income: 8_000,
            outcome: 8_000,
          },
          TODAY,
        ),
      ],
    });
    expect(f?.points[1]?.reach).toEqual(money(178_000, KZT));
  });

  it("uses dated rates for history and current rates for planned spending", () => {
    const usd = account({ id: "usd", type: "ccard", instrument: USD });
    const expense = {
      ...once,
      incomeAccount: usd.id,
      outcomeAccount: usd.id,
      incomeInstrument: USD,
      outcomeInstrument: USD,
      outcome: 10,
    };
    const f = forecastOf({
      ...input,
      ctx: context(card, usd),
      reminders: [expense],
      transactions: [transactionOf(expense, "2026-10-10")],
    });
    expect(f?.points[1]?.reach).toEqual(money(90_500, KZT));
    expect(f?.points[2]?.reach).toEqual(money(86_000, KZT));
  });

  it("adds a planned loan draw to both the balance and the debt", () => {
    const f = forecastOf({
      ...input,
      ctx: context(card, { ...loan, balance: 0 }),
      markers: [markerOf({ ...payment, incomeAccount: card.id, outcomeAccount: loan.id }, TODAY)],
    });
    expect(f?.points[1]?.reach).toEqual(money(150_000, KZT));
    expect(f?.points[1]?.debt).toEqual(money(50_000, KZT));
    expect(f?.crossing).toMatchObject({ kind: "reaches", point: f?.points[1] });
  });

  it("uses the paying leg of a cross-currency loan and caps the last payment on both sides", () => {
    const usdLoan = { ...loan, instrument: USD, balance: -150 };
    const f = forecastOf({
      ...input,
      ctx: context(card, usdLoan),
      reminders: [{ ...payment, incomeInstrument: USD, income: 100, outcome: 52_000 }],
    });
    expect(f?.points[1]?.debt).toEqual(money(25_000, KZT));
    expect(f?.points[1]?.reach).toEqual(money(48_000, KZT));
    expect(f?.points.at(-1)?.reach).toEqual(money(22_000, KZT));
    expect(f?.points.at(-1)?.debt).toEqual(money(0, KZT));
  });

  it("grows by unplanned income, stops at payoff and finds the first month covering the debt", () => {
    const f = forecastOf({
      ...input,
      ctx: context(card, loan),
      transactions: [income],
      reminders: [payment],
    });
    expect(f?.points).toHaveLength(13);
    expect(f?.points[1]?.reach).toEqual(money(170_000, KZT));
    expect(f?.points[1]?.debt).toEqual(money(150_000, KZT));
    expect(f?.crossing).toMatchObject({ kind: "reaches", point: f?.points[1] });
    expect(f?.points[4]?.debt.units).toBe(0);
    expect(f?.points[12]?.reach).toEqual(money(1_340_000, KZT));
  });

  it("marks the actual payday and keeps monthly totals independent of chart samples", () => {
    const f = forecastOf({
      ...input,
      ctx: context(card, loan),
      reminders: [salary, payment],
      months: 2,
    });
    // The instalment due on payday reduces both sides. Paying off the rest cancels the next one.
    const point = { date: salary.startDate, reach: money(170_000, KZT), debt: money(150_000, KZT) };
    expect(f?.crossing).toMatchObject({ kind: "reaches", point });
    expect(f?.points.filter((p) => p.date === point.date)).toEqual([point]);
    expect(f?.points.at(-1)?.reach).toEqual(money(240_000, KZT));
    expect(f?.monthlyChange).toEqual(money(70_000, KZT));
  });

  it("waits for the next salary if rent would overdraw the balance on or after payday", () => {
    for (const startDate of [salary.startDate, "2026-12-01"]) {
      const f = forecastOf({
        ...input,
        ctx: context(card, loan),
        reminders: [salary, { ...rent, startDate }],
      });
      expect(f?.crossing).toMatchObject({ kind: "reaches", point: { date: "2026-12-20" } });
    }
  });

  it("reserves average spending through the day before the next salary, without rounding drift", () => {
    const f = forecastOf({
      ...input,
      ctx: context(card, loan),
      reminders: [salary],
      transactions: [transactionOf({ ...rent, outcome: 30_000 }, "2026-10-01")],
      months: 2,
    });
    expect(f?.points.find((p) => p.date === salary.startDate)?.reach).toEqual(money(218_000, KZT));
    expect(f?.crossing).toMatchObject({ kind: "reaches", point: { date: "2026-12-20" } });
    expect(f?.points.at(-1)?.reach).toEqual(money(280_000, KZT));
  });

  it("uses the moved payday, skips a cancelled one and ignores transfers between own accounts", () => {
    const dep = account({ id: "dep", type: "deposit" });
    const f = forecastOf({
      ...input,
      ctx: context(card, dep, loan),
      reminders: [salary],
      markers: [
        { ...markerOf(salary, salary.startDate), state: "deleted" },
        { ...markerOf(salary, "2026-12-20"), state: "deleted" },
        markerOf(salary, "2026-12-22"),
        markerOf({ ...payment, incomeAccount: dep.id }, "2026-11-25"),
      ],
    });
    expect(f?.crossing).toMatchObject({ kind: "reaches", point: { date: "2026-12-22" } });
  });

  it("does not mark today as covered when pending expenses would leave a shortfall", () => {
    const f = forecastOf({
      ...input,
      ctx: context({ ...card, balance: 210_000 }, loan),
      reminders: [salary],
      markers: [markerOf(rent, TODAY)],
    });
    expect(f?.crossing).toMatchObject({ kind: "reaches", point: { date: salary.startDate } });
  });

  it("keeps checking monthly balances after the last scheduled payday", () => {
    const f = forecastOf({
      ...input,
      ctx: context(card, loan),
      months: 3,
      reminders: [{ ...salary, income: 10_000, endDate: salary.startDate }],
      transactions: [income],
    });
    expect(f?.crossing).toMatchObject({
      kind: "reaches",
      point: { date: "2026-12-18", reach: money(230_000, KZT) },
      minimum: money(30_000, KZT),
      through: "2027-02-18",
    });
  });

  it("rejects a monthly estimate if a bill before the next regular income would overdraw it", () => {
    const f = forecastOf({
      ...input,
      ctx: context(card, loan),
      months: 3,
      reminders: [
        { ...salary, income: 10_000, interval: "year" },
        { ...once, outcome: 50_000, startDate: "2026-12-19" },
      ],
      transactions: [income],
    });
    // December's 30,000 left over would not cover the next day's bill.
    expect(f?.crossing).toMatchObject({
      kind: "reaches",
      point: { date: "2027-01-18", reach: money(300_000, KZT) },
      minimum: money(100_000, KZT),
      through: "2027-11-19",
    });
  });

  it("looks past the chart edge for bills and skipped paydays without changing the totals", () => {
    const pay = { ...salary, startDate: "2026-12-18" };
    const f = forecastOf({
      ...input,
      months: 1,
      ctx: context(card, loan),
      reminders: [pay, { ...once, outcome: 25_000, startDate: "2027-01-19" }],
      markers: [{ ...markerOf(pay, "2027-01-18"), state: "deleted" }],
    });
    expect(f?.crossing.kind).toBe("not-yet");
    expect(f?.points.at(-1)).toEqual({
      date: pay.startDate,
      reach: money(220_000, KZT),
      debt: money(200_000, KZT),
    });
    expect(f?.monthlyChange).toEqual(money(120_000, KZT));
  });

  it("allows an exact zero before the next salary and cancels intervening loan payments", () => {
    const f = forecastOf({
      ...input,
      ctx: context(card, loan),
      reminders: [salary, once, { ...payment, startDate: "2026-11-24" }],
    });
    expect(f?.crossing).toMatchObject({
      kind: "reaches",
      point: { date: salary.startDate },
      minimum: money(0, KZT),
      through: "2026-12-19",
    });
  });

  it("shows today's planned salary only after the day's bills are counted", () => {
    const f = forecastOf({
      ...input,
      ctx: context(card, loan),
      reminders: [
        { ...salary, startDate: TODAY },
        { ...rent, startDate: TODAY, outcome: 15_000 },
      ],
    });
    expect(f?.crossing).toMatchObject({
      kind: "reaches",
      point: { date: TODAY, reach: money(205_000, KZT) },
      minimum: money(5_000, KZT),
      through: "2026-12-17",
    });
    expect(f?.points[0]?.reach).toEqual(money(205_000, KZT));
  });

  it("distinguishes no loan, already covered and still short", () => {
    expect(forecastOf(input)?.crossing.kind).toBe("no-debt");
    expect(forecastOf({ ...input, ctx: context(card, loan) })?.crossing.kind).toBe("not-yet");
    expect(
      forecastOf({ ...input, ctx: context({ ...card, balance: 900_000 }, loan) })?.crossing.kind,
    ).toBe("covered");
  });

  it("replaces past income in a planned category, but not for a single planned bonus", () => {
    const earlier = { ...income, payee: "Old employer", tag: ["pay"] };
    const pay = { ...salary, tag: ["pay"] };
    const next = (reminders: Parameters<typeof forecastOf>[0]["reminders"]) =>
      forecastOf({ ...input, transactions: [earlier], reminders })?.points[1]?.reach;
    expect(next([pay])).toEqual(money(220_000, KZT));
    expect(next([{ ...pay, interval: null, startDate: "2026-12-01" }])).toEqual(
      money(340_000, KZT),
    );
  });

  it("shows the early payoff when the balance includes interest to come", () => {
    const terms = { percent: 18, startDate: "2026-11-20", endDateOffsetInterval: "month" };
    const gross = { ...loan, ...terms, endDateOffset: 11, balance: -600_000 };
    const run = (balance: number) =>
      forecastOf({ ...input, ctx: context(card, { ...gross, balance }), reminders: [payment] });
    const f = run(-600_000);
    // twelve instalments of 50 000 ₸ discounted daily at 18% a year
    expect(f?.early).toBe(true);
    expect(f?.points[0]?.debt.units).toBeGreaterThan(money(548_000, KZT).units);
    expect(f?.points[0]?.debt.units).toBeLessThan(money(555_000, KZT).units);
    expect(f?.points.at(-1)?.debt.units).toBe(0);
    // a balance that is already the principal stays as it is
    expect(run(-545_000)?.early).toBe(false);
    expect(run(-545_000)?.points[0]?.debt).toEqual(money(545_000, KZT));
  });
});
