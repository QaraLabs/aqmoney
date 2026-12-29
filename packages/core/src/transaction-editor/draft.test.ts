import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { money, toUnits } from "#/lib/money.ts";
import { joinAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { balanceAfter, newPayee, newValues, toDraft, transactionFrom, valuesOf } from "./draft.ts";

const d = demoDiff(new Date(2026, 10, 18));
const instruments = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const accounts = (d.account ?? []).filter((a) => a.id !== demoIds.account.service);
const ledger: Ledger = {
  user: (d.user ?? [])[0],
  users: d.user ?? [],
  enteredBy: () => undefined,
  currency: demoIds.instrument.KZT,
  instruments,
  accounts,
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  joined: joinAccounts(accounts),
  tags: d.tag ?? [],
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  merchants: d.merchant ?? [],
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
  currencyOf: (id) => instruments.get(id) ?? { shortTitle: "?" },
};
const A = demoIds.account;
const today = new Date(2026, 10, 18);
const card = ledger.accountsById.get(A.card)!;

describe("editor draft", () => {
  it("starts a new expense on the filtered account, today", () => {
    const values = newValues(ledger, A.usdCard, today);
    expect(values).toMatchObject({ kind: "expense", account: A.usdCard, date: "2026-11-18" });
    // a debt account cannot take an expense
    expect(newValues(ledger, A.debt, today).account).not.toBe(A.debt);
  });

  it("starts on the first default that can be used, unless the screen filters an account", () => {
    expect(newValues(ledger, undefined, today, [A.usdCard, A.card]).account).toBe(A.usdCard);
    expect(newValues(ledger, A.card, today, [A.usdCard]).account).toBe(A.card);
    expect(newValues(ledger, undefined, today, ["", A.debt, A.wallet]).account).toBe(A.wallet);
    expect(newValues(ledger, undefined, today, [A.debt]).account).toBe(A.card);
  });

  it("evaluates math and builds an expense with its category", () => {
    const result = toDraft(
      { ...newValues(ledger, A.card, today), amount: "1200+350*2", categories: [demoIds.tag.cafe] },
      ledger,
    );
    expect(result).toMatchObject({
      ok: true,
      draft: {
        kind: "expense",
        amount: money(1900, demoIds.instrument.KZT),
        tags: [demoIds.tag.cafe],
      },
    });
  });

  it("puts each problem next to its field", () => {
    const base = newValues(ledger, A.card, today);
    expect(toDraft({ ...base, amount: "12+" }, ledger)).toMatchObject({
      field: "amount",
      problem: "amount-invalid",
    });
    expect(toDraft({ ...base, amount: "0" }, ledger)).toMatchObject({
      field: "amount",
      problem: "amount-not-positive",
    });
    expect(
      toDraft({ ...base, kind: "transfer", amount: "10", from: A.card, to: A.card }, ledger),
    ).toMatchObject({ field: "to", problem: "same-account" });
    expect(
      toDraft({ ...base, kind: "transfer", amount: "10", from: A.card, to: A.usdt }, ledger),
    ).toMatchObject({ field: "received", problem: "received-missing" });
  });

  it("keeps another member's personal account from spending or sending, but lets money arrive", () => {
    const shared: Ledger = {
      ...ledger,
      users: [...ledger.users, { ...ledger.user, id: 2, email: "anna@example.com" }],
      accountsById: new Map(
        [...ledger.accountsById].map(([id, a]) => [id, id === A.usdCard ? { ...a, role: 2 } : a]),
      ),
    };
    const base = newValues(shared, A.card, today);
    expect(toDraft({ ...base, amount: "5", account: A.usdCard }, shared)).toMatchObject({
      field: "account",
      problem: "account-not-yours",
    });
    expect(
      toDraft({ ...base, kind: "transfer", amount: "5", from: A.usdCard, to: A.card }, shared),
    ).toMatchObject({ field: "from", problem: "account-not-yours" });
    expect(
      toDraft(
        { ...base, kind: "transfer", amount: "5", from: A.card, to: A.usdCard, received: "1" },
        shared,
      ),
    ).toMatchObject({ ok: true });
  });

  it("takes both sides of a cross-currency transfer", () => {
    const result = toDraft(
      {
        ...newValues(ledger, A.card, today),
        kind: "transfer",
        amount: "27750",
        received: "61,40",
        from: A.card,
        to: A.usdt,
      },
      ledger,
    );
    expect(result).toMatchObject({
      ok: true,
      draft: {
        outcome: money(27_750, demoIds.instrument.KZT),
        income: money(61.4, demoIds.instrument.USDT),
      },
    });
  });

  it("records a purchase in another currency with what the account was charged", () => {
    const usd = String(demoIds.instrument.USD);
    const base = { ...newValues(ledger, A.card, today), amount: "100", currency: usd };
    expect(toDraft(base, ledger)).toMatchObject({ field: "charged", problem: "charged-missing" });
    const result = toDraft({ ...base, charged: "51 200" }, ledger);
    if (!result.ok) {
      throw new Error(result.problem);
    }
    const saved = transactionFrom(result.draft, undefined, ledger.user.id);
    expect(saved).toMatchObject({
      outcome: 51_200,
      outcomeInstrument: demoIds.instrument.KZT,
      opOutcome: 100,
      opOutcomeInstrument: demoIds.instrument.USD,
    });
    // and reads back the same way
    expect(valuesOf(saved, ledger, "en")).toMatchObject({
      amount: "100",
      currency: usd,
      charged: "51 200",
    });
    // the account moves by what it was charged
    expect(balanceAfter(card, { ...base, charged: "51 200" }, undefined, ledger)).toEqual(
      money(card.balance - 51_200, card.instrument),
    );
  });

  it("reads a debt back as lent or borrowed, on the reader's account", () => {
    const rows = d.transaction ?? [];
    const lent = rows.find((t) => t.incomeAccount === A.debt && t.payee === "Arman")!;
    expect(valuesOf(lent, ledger, "en")).toMatchObject({
      kind: "lent",
      account: A.wallet,
      payee: `merchant:${demoIds.merchant.arman}`,
    });
    const borrowed = rows.find((t) => t.outcomeAccount === A.debt && t.payee === "Dana")!;
    expect(valuesOf(borrowed, ledger, "en")).toMatchObject({
      kind: "borrowed",
      account: A.wallet,
      payee: "payee:Dana",
    });
  });

  it("writes a debt to the debt account and asks who it is with", () => {
    const base = { ...newValues(ledger, A.usdCard, today), kind: "lent" as const, amount: "100" };
    expect(toDraft(base, ledger)).toMatchObject({
      ok: false,
      field: "payee",
      problem: "person-missing",
    });
    const result = toDraft({ ...base, payee: "payee:Sam" }, ledger);
    if (!result.ok) {
      throw new Error(result.problem);
    }
    const row = transactionFrom(result.draft, undefined, ledger.user.id);
    expect(row).toMatchObject({
      outcomeAccount: A.usdCard,
      incomeAccount: A.debt,
      incomeInstrument: demoIds.instrument.USD,
      income: 100,
      payee: "Sam",
    });
    expect(valuesOf(row, ledger, "en")).toMatchObject({ kind: "lent", account: A.usdCard });
  });

  it("keeps several categories, the first one the category", () => {
    const tags = [demoIds.tag.groceries, demoIds.tag.gifts];
    const row = (d.transaction ?? []).find((t) => t.tag?.length === 2)!;
    expect(valuesOf(row, ledger, "en").categories).toEqual(tags);
    const result = toDraft(
      { ...valuesOf(row, ledger, "en"), categories: [...tags].reverse() },
      ledger,
    );
    expect(result).toMatchObject({ ok: true, draft: { tags: [...tags].reverse() } });
  });

  it("edits a row in place and keeps what the editor does not show", () => {
    const original = (d.transaction ?? []).find((t) => t.outcomeBankID === "op-1002")!;
    const values = valuesOf(original, ledger, "en");
    expect(values.kind).toBe("expense");
    const result = toDraft({ ...values, amount: `${values.amount}+100` }, ledger);
    if (!result.ok) {
      throw new Error(result.problem);
    }
    const saved = transactionFrom(result.draft, original, ledger.user.id);
    expect(saved.id).toBe(original.id);
    expect(saved.outcomeBankID).toBe("op-1002");
    expect(toUnits(saved.outcome)).toBe(toUnits(original.outcome) + toUnits(100));
  });

  it("shows the balance after the edit, not counting the original twice", () => {
    const original = (d.transaction ?? []).find(
      (t) => t.outcomeAccount === A.card && t.incomeAccount === A.card && !t.deleted,
    )!;
    const values = {
      ...valuesOf(original, ledger, "en"),
      amount: valuesOf(original, ledger, "en").amount,
    };
    // unchanged amount: the balance stays as it is
    expect(balanceAfter(card, values, original, ledger)).toEqual(
      money(card.balance, card.instrument),
    );
    // a new 1 000 expense lowers it by 1 000
    expect(
      balanceAfter(
        card,
        { ...newValues(ledger, A.card, today), amount: "1000" },
        undefined,
        ledger,
      ),
    ).toEqual(money(card.balance - 1000, card.instrument));
  });

  it("counts what a transfer takes from one account and brings to the other", () => {
    const usdt = ledger.accountsById.get(A.usdt)!;
    const values = {
      ...newValues(ledger, A.card, today),
      kind: "transfer" as const,
      from: A.card,
      to: A.usdt,
      amount: "27750",
      received: "61.40",
    };
    expect(balanceAfter(card, values, undefined, ledger)).toEqual(
      money(card.balance - 27_750, card.instrument),
    );
    expect(balanceAfter(usdt, values, undefined, ledger)).toEqual(
      money(usdt.balance + 61.4, usdt.instrument),
    );
  });
});

describe("newPayee", () => {
  const initial = newValues(ledger, A.card, today);

  it("makes a payee record of a name typed in", () => {
    const made = newPayee({ ...initial, payee: "payee: Corner Bakery " }, initial, 7);
    expect(made).toMatchObject({ title: "Corner Bakery", user: 7 });
  });

  it("makes none for a known payee, an empty field or a transfer", () => {
    const known = `merchant:${demoIds.merchant.magnum}`;
    expect(newPayee({ ...initial, payee: known }, initial, 7)).toBeNull();
    expect(newPayee(initial, initial, 7)).toBeNull();
    expect(
      newPayee({ ...initial, kind: "transfer", payee: "payee:Bakery" }, initial, 7),
    ).toBeNull();
  });

  it("leaves a text the row already had without a record", () => {
    const imported = { ...initial, payee: "payee:Green Bazaar" };
    expect(newPayee({ ...imported, comment: "flowers" }, imported, 7)).toBeNull();
  });
});
