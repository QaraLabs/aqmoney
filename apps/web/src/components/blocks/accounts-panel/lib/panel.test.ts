import { describe, expect, it } from "vite-plus/test";

import { convert, money } from "#/lib/money.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { transactionSchema } from "#/shared/api/zenmoney/schema.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { accountsPanel, debtsOf, outOfBalance, panelGroups } from "./panel";

const d = demoDiff(new Date(2026, 10, 18));
// the replica never publishes another client's service account
const accounts = (d.account ?? []).filter((a) => a.id !== demoIds.account.service);
const base = d.transaction?.[0];
const wallet = accounts.find((a) => a.id === demoIds.account.wallet);
if (!base || !wallet) throw new Error("fixture changed");
const rates = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const merchants = new Map((d.merchant ?? []).map((m) => [m.id, m]));
const { KZT, USD } = demoIds.instrument;
const A = demoIds.account;
const M = demoIds.merchant;
const debtAccounts = new Set([A.debt]);

let n = 0;
/** A debt row: `lent` moves money from the wallet into the debt account, `borrowed` the other way. */
function debt(
  kind: "lent" | "borrowed",
  amount: number,
  more: Partial<Transaction> = {},
): Transaction {
  const instrument = more.incomeInstrument ?? more.outcomeInstrument ?? KZT;
  const [from, to] = kind === "lent" ? [A.wallet, A.debt] : [A.debt, A.wallet];
  // parsed, so the row is a valid one whatever `more` overrides
  return transactionSchema.parse({
    ...base,
    id: `debt-${n++}`,
    deleted: false,
    outcomeAccount: from,
    incomeAccount: to,
    outcomeInstrument: instrument,
    incomeInstrument: instrument,
    outcome: amount,
    income: amount,
    merchant: null,
    payee: null,
    ...more,
  });
}

const debts = (rows: Transaction[]) => {
  const result = debtsOf(rows, debtAccounts, merchants, KZT, rates);
  // both lists, by name: the cases below are about who is listed, not under which heading
  const people = [...result.owedToMePeople, ...result.iOwePeople].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return { ...result, people };
};
const amounts = (people: readonly { name: string; amount: { units: number } }[]) =>
  people.map((p) => [p.name, p.amount.units / 10_000]);

describe("accounts panel", () => {
  it("lists all four groups in order, archived accounts apart and out of every total", () => {
    const { balance, groups } = panelGroups(accounts, KZT, rates);
    expect(groups.map((g) => g.group)).toEqual(["accounts", "savings", "debts", "loans"]);
    const open = accounts.filter((a) => a.inBalance && !a.archive);
    expect(open.map((a) => a.id)).not.toContain(A.deposit);
    const expected = open.reduce(
      (sum, a) => sum + convert(money(a.balance, a.instrument), KZT, rates).money.units,
      0,
    );
    expect(balance.money).toEqual({ units: expected, instrument: KZT });
    // the USD card was converted
    expect(open.some((a) => a.instrument === USD)).toBe(true);
    expect(balance.rateDate).not.toBeNull();

    const [cards, savings, , loans] = groups;
    expect(cards?.archived.map((a) => a.id)).toEqual([A.oldCard]);
    expect(cards?.accounts.map((a) => a.id)).not.toContain(A.oldCard);
    // a deposit is savings
    expect(savings?.accounts.map((a) => a.id)).toContain(A.deposit);
    expect(loans?.accounts.map((a) => a.id)).toEqual([A.loan]);
    expect(loans?.archived.map((a) => a.id)).toEqual([A.oldLoan]);
    expect(loans?.total.money.units).toBeLessThan(0);
    expect(loans?.archivedTotal.money).toEqual(money(0, KZT));
  });

  it("keeps an archived account with money out of Balance and its group total, and reports it apart", () => {
    const archived: Account = { ...wallet, id: "archived-cash", archive: true, balance: 7000 };
    const before = panelGroups(accounts, KZT, rates);
    const after = panelGroups([...accounts, archived], KZT, rates);
    expect(after.balance).toEqual(before.balance);
    expect(after.groups[0]?.total).toEqual(before.groups[0]?.total);
    expect(after.groups[0]?.archivedTotal.money).toEqual(money(7000, KZT));
    // a group with no accounts still shows, at zero
    const empty = panelGroups([wallet], KZT, rates).groups;
    expect(empty.map((g) => [g.group, g.total.money.units])).toEqual([
      ["accounts", wallet.balance * 10_000],
      ["savings", 0],
      ["debts", 0],
      ["loans", 0],
    ]);
  });

  it("counts a card kept out of the balance in its group total, not in Balance, and marks it", () => {
    const card = accounts.find((a) => a.id === A.businessCard);
    if (!card) throw new Error("fixture changed");
    const others = accounts.filter((a) => a.id !== card.id);
    const before = panelGroups(others, KZT, rates);
    const after = panelGroups(accounts, KZT, rates);
    expect(after.groups[0]?.accounts).toContain(card);
    expect(after.balance).toEqual(before.balance);
    expect(after.groups[0]?.total.money.units).toBe(
      (before.groups[0]?.total.money.units ?? 0) + card.balance * 10_000,
    );
    expect(outOfBalance(card)).toBe(true);
    expect(after.someOutOfBalance).toBe(true);
    // the debt account is never listed, and an archived account is marked Archived instead
    const debtAccount = accounts.find((a) => a.id === A.debt);
    expect(debtAccount && outOfBalance(debtAccount)).toBe(false);
    expect(outOfBalance({ ...card, archive: true })).toBe(false);
    expect(panelGroups([wallet], KZT, rates).someOutOfBalance).toBe(false);
  });

  it("lists the demo's debts under owe me and I owe, each person once", () => {
    const { debts: demo } = accountsPanel({
      accounts,
      transactions: d.transaction ?? [],
      merchantsById: merchants,
      currency: KZT,
      rates,
    });
    expect(amounts(demo.owedToMePeople)).toEqual([["Arman", 5000]]);
    expect(amounts(demo.iOwePeople)).toEqual([["Dana", 25000]]);
    expect(demo.owedToMe).toEqual(money(5000, KZT));
    expect(demo.iOwe).toEqual(money(25000, KZT));
  });
});

// Every way the per-person list could differ from ZenMoney's own, each from synthetic rows.
describe("debts per person", () => {
  it("lent is owed to me, borrowed is what I owe, and repayments reduce them", () => {
    const result = debts([
      debt("lent", 1000, { payee: "Sam" }),
      debt("borrowed", 400, { payee: "Sam" }), // Sam paid part back
      debt("borrowed", 2000, { payee: "Kim" }),
      debt("lent", 500, { payee: "Kim" }), // I paid Kim part back
    ]);
    expect(amounts(result.owedToMePeople)).toEqual([["Sam", 600]]);
    expect(amounts(result.iOwePeople)).toEqual([["Kim", 1500]]);
    expect(result.owedToMe).toEqual(money(600, KZT));
    expect(result.iOwe).toEqual(money(1500, KZT));
  });

  it("nets both directions of one person into one entry and leaves settled people out", () => {
    const result = debts([
      debt("lent", 1000, { payee: "Sam" }),
      debt("borrowed", 300, { payee: "Sam" }),
      debt("lent", 250, { payee: "Lee" }),
      debt("borrowed", 250, { payee: "Lee" }),
    ]);
    expect(amounts(result.people)).toEqual([["Sam", 700]]);
    expect(result.iOwePeople).toEqual([]);
  });

  it("is one person whether picked from the payees or typed, in any case or spacing", () => {
    const result = debts([
      debt("lent", 1000, { merchant: M.arman, payee: "Arman" }),
      debt("lent", 200, { payee: "  arman " }),
      debt("borrowed", 100, { payee: "ARMAN" }),
    ]);
    expect(amounts(result.people)).toEqual([["Arman", 1100]]);
  });

  it("follows the merchant when it was renamed or the payee text differs", () => {
    const renamed = new Map(merchants).set(M.arman, {
      ...(merchants.get(M.arman) ?? never()),
      title: "Arman K.",
    });
    const result = debtsOf(
      [
        debt("lent", 1000, { merchant: M.arman, payee: "Arman" }),
        debt("lent", 300, { merchant: M.arman, payee: "Arman Bekovich" }),
        // typed later under the old name: still Arman, through the first row
        debt("borrowed", 100, { payee: "arman" }),
      ],
      debtAccounts,
      renamed,
      KZT,
      rates,
    );
    expect(amounts(result.owedToMePeople)).toEqual([["Arman K.", 1200]]);
  });

  it("falls back to the payee text for a deleted merchant, and keeps rows naming nobody together", () => {
    const result = debts([
      debt("lent", 800, { merchant: M.deletedShop, payee: "Rita", date: "2026-11-02" }),
      // the latest row names the person
      debt("lent", 100, { payee: "rita", date: "2026-10-01" }),
      debt("lent", 50),
      debt("lent", 25, { payee: "   " }),
    ]);
    expect(amounts(result.people)).toEqual([
      ["", 75],
      ["Rita", 900],
    ]);
  });

  it("skips deleted rows, rows between two debt accounts, and rows whose debt side is gone", () => {
    const result = debts([
      debt("lent", 1000, { payee: "Sam" }),
      debt("lent", 999, { payee: "Sam", deleted: true }),
      debt("lent", 500, { payee: "Sam", incomeAccount: A.debt, outcomeAccount: A.debt }),
      // the debt account was deleted under this row
      debt("borrowed", 300, { payee: "Sam", outcomeAccount: null }),
    ]);
    expect(amounts(result.people)).toEqual([["Sam", 1000]]);
  });

  it("converts a debt in another currency explicitly, per currency, naming the rate date", () => {
    const usd = { incomeInstrument: USD, outcomeInstrument: USD };
    const result = debts([
      debt("lent", 100, { payee: "Max", ...usd }),
      debt("lent", 1000, { payee: "Max" }),
    ]);
    const [max] = result.people;
    expect(max?.native).toEqual([money(100, USD), money(1000, KZT)]);
    const converted = convert(money(100, USD), KZT, rates);
    expect(max?.amount.units).toBe(converted.money.units + 1000 * 10_000);
    expect(max?.rateDate).toBe(converted.rateDate);
    expect(result.rateDate).toBe(converted.rateDate);

    // lent and repaid in dollars in uneven parts: settled exactly, not left with a rounding rest
    const settled = debts([
      debt("lent", 33.33, { payee: "Max", ...usd }),
      debt("lent", 66.67, { payee: "Max", ...usd }),
      debt("borrowed", 100, { payee: "Max", ...usd }),
    ]);
    expect(settled.people).toEqual([]);
    expect(settled.rateDate).toBeNull();
  });

  it("takes the leg on the debt account when the other side is in another currency", () => {
    // lent 100 $ from a tenge card: 8 050 ₸ left the card, 100 $ is owed
    const result = debts([
      debt("lent", 0, {
        payee: "Max",
        outcomeInstrument: KZT,
        outcome: 50_000,
        incomeInstrument: USD,
        income: 100,
      }),
    ]);
    expect(result.people[0]?.native).toEqual([money(100, USD)]);
  });

  it("counts archived debt accounts and leaves the debt account's start balance to nobody", () => {
    const debtAccount = accounts.find((a) => a.id === A.debt) ?? never();
    const { debts: result } = accountsPanel({
      accounts: [wallet, { ...debtAccount, archive: true, startBalance: 12_345 }],
      transactions: [debt("lent", 1000, { payee: "Sam" })],
      merchantsById: merchants,
      currency: KZT,
      rates,
    });
    expect(amounts(result.owedToMePeople)).toEqual([["Sam", 1000]]);
  });
});

function never(): never {
  throw new Error("fixture changed");
}
