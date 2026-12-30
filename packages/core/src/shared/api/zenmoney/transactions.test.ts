import { queryOnce } from "@tanstack/react-db";
import { describe, expect, it } from "vite-plus/test";

import { money, transactionKind } from "#/lib/money.ts";

import { demoDiff, demoIds } from "./fixture.ts";
import { createReplica } from "./replica.ts";
import { transactionSchema } from "./schema.ts";
import { fixtureSource } from "./source.ts";
import {
  buildTransaction,
  deletedTransaction,
  restoredTransaction,
  InvalidDraftError,
  transactionsQuery,
} from "./transactions.ts";
import type { TransactionDraft, TransactionFilter } from "./transactions.ts";

const d = demoDiff(new Date(2026, 10, 18));
const { KZT, USDT } = demoIds.instrument;
const card = { id: demoIds.account.card, instrument: KZT };
const usdt = { id: demoIds.account.usdt, instrument: USDT };
const accountTypes = new Map((d.account ?? []).map((a) => [a.id, a]));
const context = {
  user: demoIds.user,
  now: 1_800_000_000,
  id: "70000000-0000-4000-8000-000000000001",
};

describe("buildTransaction", () => {
  it("builds an expense, an income and a cross-currency transfer with every required field", () => {
    const expense = buildTransaction(
      {
        kind: "expense",
        account: card,
        amount: money(1200.5, KZT),
        tags: [demoIds.tag.groceries],
        payee: "  Green Market ",
        date: "2026-11-18",
      },
      context,
    );
    expect(transactionSchema.parse(expense)).toEqual(expense);
    expect(expense).toMatchObject({
      id: context.id,
      user: demoIds.user,
      created: context.now,
      changed: context.now,
      deleted: false,
      incomeAccount: card.id,
      outcomeAccount: card.id,
      income: 0,
      outcome: 1200.5,
      tag: [demoIds.tag.groceries],
      payee: "Green Market",
      comment: null,
    });
    expect(transactionKind(expense, accountTypes)).toBe("expense");

    const income = buildTransaction(
      { kind: "income", account: card, amount: money(650_000, KZT), date: "2026-11-10" },
      context,
    );
    expect(income).toMatchObject({ income: 650_000, outcome: 0, tag: null });
    expect(transactionKind(income, accountTypes)).toBe("income");

    const transfer = buildTransaction(
      {
        kind: "transfer",
        from: card,
        to: usdt,
        outcome: money(27_750, KZT),
        income: money(61.4, USDT),
        date: "2026-11-15",
      },
      context,
    );
    expect(transfer).toMatchObject({
      outcomeAccount: card.id,
      outcomeInstrument: KZT,
      outcome: 27_750,
      incomeAccount: usdt.id,
      incomeInstrument: USDT,
      income: 61.4,
      tag: null,
    });
    // a transfer is never income or expense
    expect(transactionKind(transfer, accountTypes)).toBe("transfer");
  });

  it("builds a debt as ZenMoney does: a transfer with the debt account, in the money's currency", () => {
    const debtAccount = { id: demoIds.account.debt };
    const lent = buildTransaction(
      {
        kind: "debt",
        direction: "lent",
        account: usdt,
        debt: debtAccount,
        amount: money(100, USDT),
        payee: "Sam",
        date: "2026-11-18",
      },
      context,
    );
    expect(transactionSchema.parse(lent)).toEqual(lent);
    expect(lent).toMatchObject({
      outcomeAccount: usdt.id,
      outcomeInstrument: USDT,
      outcome: 100,
      incomeAccount: debtAccount.id,
      // the debt account is in tenge; the debt stays in the currency it was lent in
      incomeInstrument: USDT,
      income: 100,
      payee: "Sam",
      tag: null,
    });
    expect(transactionKind(lent, accountTypes)).toBe("debt");

    const borrowed = buildTransaction(
      {
        kind: "debt",
        direction: "borrowed",
        account: card,
        debt: debtAccount,
        amount: money(25_000, KZT),
        date: "2026-11-18",
      },
      context,
    );
    expect(borrowed).toMatchObject({
      outcomeAccount: debtAccount.id,
      outcome: 25_000,
      incomeAccount: card.id,
      income: 25_000,
    });
  });

  it("generates a UUID when no id is given", () => {
    const t = buildTransaction(
      { kind: "expense", account: card, amount: money(1, KZT), date: "2026-11-18" },
      { user: 1 },
    );
    expect(t.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("rejects drafts ZenMoney would not accept", () => {
    const bad: Array<[TransactionDraft, string]> = [
      [
        { kind: "expense", account: card, amount: money(0, KZT), date: "2026-11-18" },
        "amount-not-positive",
      ],
      [
        { kind: "expense", account: card, amount: money(5, USDT), date: "2026-11-18" },
        "currency-mismatch",
      ],
      [
        {
          kind: "transfer",
          from: card,
          to: card,
          outcome: money(1, KZT),
          income: money(1, KZT),
          date: "2026-11-18",
        },
        "same-account",
      ],
    ];
    for (const [draft, problem] of bad) {
      expect(() => buildTransaction(draft, context)).toThrow(InvalidDraftError);
      expect(() => buildTransaction(draft, context)).toThrow(problem);
    }
  });

  it("is accepted by the engine, soft-deleted with deleted: true and restored as a new row", async () => {
    const replica = createReplica(fixtureSource(d));
    await replica.sync();
    const t = buildTransaction(
      { kind: "expense", account: card, amount: money(990, KZT), date: "2026-11-18" },
      { user: demoIds.user },
    );
    await replica.save({ transaction: [t] });
    expect(replica.get("transaction").get(t.id)?.outcome).toBe(990);
    await replica.save({ transaction: [deletedTransaction(t)] });
    expect(replica.get("transaction").get(t.id)?.deleted).toBe(true);
    // deletion is final: the server answers the same row still deleted
    await replica.save({ transaction: [{ ...t, deleted: false }] });
    expect(replica.get("transaction").get(t.id)?.deleted).toBe(true);
    const restored = restoredTransaction(t);
    await replica.save({ transaction: [restored] });
    expect(replica.get("transaction").get(t.id)?.deleted).toBe(true);
    expect(replica.get("transaction").get(restored.id)).toMatchObject({
      deleted: false,
      outcome: 990,
      created: t.created,
    });
  });
});

describe("transactionsQuery", () => {
  const list = d.transaction ?? [];

  it("leaves out deleted rows, filters by date range, newest first", async () => {
    const replica = createReplica(fixtureSource(d));
    await replica.sync();
    const run = (filter: TransactionFilter) =>
      queryOnce((q) => transactionsQuery(q, replica.collections.transaction, filter));

    const all = await run({});
    expect(all.some((t) => t.deleted)).toBe(false);
    expect(all.length).toBe(list.filter((t) => !t.deleted).length);
    for (let i = 1; i < all.length; i++) {
      expect((all[i - 1]?.date ?? "") >= (all[i]?.date ?? "")).toBe(true);
    }
    const november = await run({ from: "2026-11-01", to: "2026-12-01" });
    expect(november.every((t) => t.date >= "2026-11-01" && t.date < "2026-12-01")).toBe(true);
    expect(await run({ includeDeleted: true })).toHaveLength(list.length);
  });
});
