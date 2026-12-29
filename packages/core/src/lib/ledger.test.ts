import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import {
  balanceHistory,
  categorySide,
  firstDatedDay,
  flowOf,
  flowsOf,
  movementOf,
  movementTone,
} from "./ledger.ts";
import type { LedgerContext } from "./ledger.ts";
import { convert, money, toUnits } from "./money.ts";

const d = demoDiff(new Date(2026, 10, 18));
const accountsById = new Map((d.account ?? []).map((a) => [a.id, a]));
const rates = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const KZT = demoIds.instrument.KZT;
const USD = demoIds.instrument.USD;
const context: LedgerContext = { currency: KZT, rates, accountsById };
const A = demoIds.account;

const row = (over: Partial<Transaction>): Transaction => {
  const base = d.transaction?.[0];
  if (!base) {
    throw new Error("fixture changed");
  }
  return { ...base, deleted: false, tag: null, ...over };
};
const expense = (account: string, amount: number, instrument: number = KZT) =>
  row({
    incomeAccount: account,
    outcomeAccount: account,
    incomeInstrument: instrument,
    outcomeInstrument: instrument,
    income: 0,
    outcome: amount,
  });
const income = (account: string, amount: number) =>
  row({
    incomeAccount: account,
    outcomeAccount: account,
    incomeInstrument: KZT,
    outcomeInstrument: KZT,
    income: amount,
    outcome: 0,
  });
const transfer = (from: string, to: string, out: number, inc = out, toInstrument: number = KZT) =>
  row({
    outcomeAccount: from,
    incomeAccount: to,
    outcomeInstrument: KZT,
    incomeInstrument: toInstrument,
    outcome: out,
    income: inc,
  });

describe("what a transaction means", () => {
  it("tells savings transfers and debts from plain transfers", () => {
    expect(movementOf(transfer(A.card, A.deposit, 100), accountsById)).toBe("to-savings");
    expect(movementOf(transfer(A.deposit, A.card, 100), accountsById)).toBe("from-savings");
    expect(movementOf(transfer(A.card, A.wallet, 100), accountsById)).toBe("transfer");
    expect(movementOf(transfer(A.card, A.debt, 100), accountsById)).toBe("debt");
    expect(movementOf(expense(A.card, 5), accountsById)).toBe("expense");
  });

  it("paints money put into savings blue and money taken out gold", () => {
    expect(movementTone["to-savings"]).toBe(movementTone.transfer);
    expect(movementTone.transfer).toBe("transfer");
    expect(movementTone["from-savings"]).toBe("savings");
    expect(movementTone.expense).toBe("plain");
  });
});

describe("flows", () => {
  it("keeps income, expenses and transfers apart and nets savings", () => {
    const flows = flowsOf(
      [
        income(A.card, 1000),
        expense(A.card, 300),
        transfer(A.card, A.wallet, 50),
        transfer(A.card, A.deposit, 200),
        transfer(A.deposit, A.card, 40),
        transfer(A.card, A.debt, 70),
        { ...expense(A.card, 999), deleted: true },
      ],
      context,
    );
    expect(flows.income.money).toEqual(money(1000, KZT));
    expect(flows.expenses.money).toEqual(money(300, KZT));
    expect(flows.transfers.money).toEqual(money(290, KZT));
    expect(flows.debts.money).toEqual(money(70, KZT));
    expect(flows.income.rateDate).toBeNull();
  });

  it("converts other currencies explicitly and names the rate date", () => {
    const flows = flowsOf([expense(A.usdCard, 10, USD), expense(A.card, 1)], context);
    const converted = convert(money(10, USD), KZT, rates).money.units;
    expect(flows.expenses.money.units).toBe(converted + toUnits(1));
    expect(flows.expenses.rateDate).not.toBeNull();
  });
});

const tagged = (t: Transaction, tag: string) => ({ ...t, tag: [tag] });

describe("report flows", () => {
  const tagsById = new Map((d.tag ?? []).map((t) => [t.id, t]));
  const T = demoIds.tag;

  it("knows one-sided categories only", () => {
    expect(categorySide(tagsById.get(T.groceries))).toBe("expense");
    expect(categorySide(tagsById.get(T.salary))).toBe("income");
    expect(categorySide(undefined)).toBeNull();
  });

  it("nets a refund against its expense category and leaves transfers out", () => {
    expect(flowOf(tagged(expense(A.card, 300), T.groceries), accountsById, tagsById)).toEqual({
      side: "expense",
      amount: money(300, KZT),
      refund: false,
    });
    expect(flowOf(tagged(income(A.card, 120), T.groceries), accountsById, tagsById)).toEqual({
      side: "expense",
      amount: money(-120, KZT),
      refund: true,
    });
    expect(flowOf(tagged(expense(A.card, 50), T.salary), accountsById, tagsById)).toMatchObject({
      side: "income",
      refund: true,
    });
    expect(flowOf(income(A.card, 10), accountsById, tagsById)?.side).toBe("income");
    expect(flowOf(transfer(A.card, A.deposit, 100), accountsById, tagsById)).toBeNull();
    expect(flowOf(transfer(A.card, A.debt, 100), accountsById, tagsById)).toBeNull();
    expect(flowOf({ ...expense(A.card, 1), deleted: true }, accountsById, tagsById)).toBeNull();
  });

  it("counts an opening amount dated at the epoch as neither income nor an expense", () => {
    const opening = { ...income(A.deposit, 500), date: "1970-01-01" };
    const borrowed = { ...expense(A.loan, 300), date: "1970-01-01" };
    expect(flowOf(opening, accountsById, tagsById)).toBeNull();
    expect(flowOf(borrowed, accountsById, tagsById)).toBeNull();
    const flows = flowsOf([opening, borrowed, income(A.card, 10)], context);
    expect(flows.income.money).toEqual(money(10, KZT));
    expect(flows.expenses.money).toEqual(money(0, KZT));
  });
});

const at = (t: Transaction, date: string) => ({ ...t, date });

describe("balance history", () => {
  const card = { id: A.card, instrument: KZT, balance: 1000, archive: false };
  const usd = { id: A.usdCard, instrument: USD, balance: 20, archive: false };

  it("rebuilds past balances backwards from today's, future-dated rows included", () => {
    const history = balanceHistory(
      [card, usd],
      [
        at(expense(A.card, 100), "2026-01-05"),
        at(transfer(A.card, A.usdCard, 300, 6, USD), "2026-01-10"),
        at(income(A.card, 50), "2026-02-01"),
        { ...at(expense(A.card, 999), "2026-01-20"), deleted: true },
      ],
      ["2026-01-01", "2026-01-05", "2026-01-31", "2026-02-01"],
    );
    expect(history.get(A.card)?.map((m) => m.units / 10_000)).toEqual([1350, 1250, 950, 1000]);
    expect(history.get(A.usdCard)?.map((m) => m.units / 10_000)).toEqual([14, 14, 20, 20]);
    expect(history.get(A.usdCard)?.[0]?.instrument).toBe(USD);
  });

  it("counts an archived account up to its last transaction and as zero after it", () => {
    const closed = { id: A.card, instrument: KZT, balance: 1000, archive: true };
    const unused = { id: A.usdCard, instrument: USD, balance: 20, archive: true };
    const history = balanceHistory(
      [closed, unused],
      [
        at(expense(A.card, 100), "2026-01-05"),
        { ...at(expense(A.card, 50), "2026-03-01"), deleted: true },
      ],
      ["2026-01-01", "2026-01-05", "2026-01-06", "2026-02-01"],
    );
    expect(history.get(A.card)?.map((m) => m.units / 10_000)).toEqual([1100, 1000, 0, 0]);
    expect(history.get(A.usdCard)?.map((m) => m.units)).toEqual([0, 0, 0, 0]);
  });
});

describe("the first dated day", () => {
  it("skips opening amounts dated at the epoch, and deleted rows", () => {
    const rows = [
      { ...income(A.deposit, 500), date: "1970-01-01" },
      { ...expense(A.card, 10), date: "2024-03-02", deleted: true },
      { ...expense(A.card, 10), date: "2024-05-07" },
      { ...income(A.deposit, 20), date: "2025-01-15" },
    ];
    expect(firstDatedDay(rows)).toBe("2024-05-07");
    expect(firstDatedDay(rows, (t) => t.incomeAccount === A.deposit)).toBe("2025-01-15");
    expect(firstDatedDay(rows.slice(0, 2))).toBeNull();
  });
});
