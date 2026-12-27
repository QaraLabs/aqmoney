import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { joinAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { accountOptions, categoryOptions } from "./options";

const d = demoDiff(new Date(2026, 10, 18));
const instruments = new Map((d.instrument ?? []).map((i) => [i.id, i]));
// as `useLedger` builds it: another client's data account is not there, archived ones only by id
const all = (d.account ?? []).filter((a) => a.id !== demoIds.account.service);
const tags = (d.tag ?? []).map((t) => (t.id === demoIds.tag.gifts ? { ...t, archive: true } : t));
const ledger: Ledger = {
  user: (d.user ?? [])[0]!,
  users: d.user ?? [],
  enteredBy: () => undefined,
  currency: demoIds.instrument.KZT,
  instruments,
  accounts: all.filter((a) => !a.archive),
  accountsById: new Map(all.map((a) => [a.id, a])),
  joined: joinAccounts(all),
  tags,
  tagsById: new Map(tags.map((t) => [t.id, t])),
  merchants: d.merchant ?? [],
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
  currencyOf: (id) => instruments.get(id) ?? { shortTitle: "?" },
};
const A = demoIds.account;
const values = (options: readonly { value: string }[]) => options.map((o) => o.value);

describe("accountOptions of a shared account", () => {
  // the demo user shares the account with someone whose id is 2, and one of the cards is theirs alone
  const shared: Ledger = {
    ...ledger,
    users: [...ledger.users, { ...ledger.user, id: 2, email: "anna@example.com" }],
    accounts: ledger.accounts.map((a) => (a.id === A.card ? { ...a, role: 2 } : a)),
  };

  it("offers another member's personal account only where money arrives", () => {
    expect(values(accountOptions(shared, "", "Deleted account"))).not.toContain(A.card);
    expect(values(accountOptions(shared, "", "Deleted account", true))).toContain(A.card);
  });

  it("offers an account whose holder is nobody here, as ZenMoney's role may name another service's user", () => {
    const stranger: Ledger = { ...shared, users: ledger.users };
    expect(values(accountOptions(stranger, "", "Deleted account"))).toContain(A.card);
  });
});

describe("accountOptions", () => {
  it("offers the open accounts, never the debt account", () => {
    const options = accountOptions(ledger, A.card, "Deleted account");
    expect(values(options)).toContain(A.card);
    expect(values(options)).not.toContain(A.debt);
    expect(values(options)).not.toContain(A.oldCard);
  });

  it("keeps a transaction's archived account, by name", () => {
    const options = accountOptions(ledger, A.oldCard, "Deleted account");
    const kept = options.find((o) => o.value === A.oldCard);
    expect(kept).toMatchObject({ label: "Halyk Bonus" });
    expect(kept?.account?.archive).toBe(true);
  });

  it("keeps the debt account an old row was entered on", () => {
    expect(accountOptions(ledger, A.debt, "Deleted account").at(-1)).toMatchObject({
      value: A.debt,
      label: "Debts",
    });
  });

  it("names an account that is gone instead of showing its id", () => {
    // deleted, or another client's data account, which the app never sees
    expect(
      accountOptions(ledger, A.service, "Deleted account").find((o) => o.value === A.service),
    ).toEqual({
      value: A.service,
      label: "Deleted account",
      account: undefined,
    });
    expect(accountOptions(ledger, "", "Deleted account")).toHaveLength(
      accountOptions(ledger, A.card, "Deleted account").length,
    );
  });
});

describe("a joined account", () => {
  const card = (current: string, other = "") =>
    accountOptions(ledger, current, "Deleted account", false, [], other).filter(
      (o) => o.account?.id === A.freedomCard,
    );

  it("is one option by its own name, in its main currency until another is chosen", () => {
    expect(card("")).toMatchObject([{ value: A.freedomCard, label: "Freedom Card" }]);
    expect(card(A.usdCard)).toMatchObject([{ value: A.usdCard, label: "Freedom Card" }]);
    expect(card("")[0]?.currencies?.map((c) => c.code)).toEqual(["KZT", "USD"]);
  });

  it("offers the other currency when the transfer's other side is on this one", () => {
    expect(card("", A.freedomCard)).toMatchObject([
      { value: A.usdCard, currencies: [{ taken: true }, { taken: false }] },
    ]);
  });

  it("is listed as usual whichever of its currencies was used", () => {
    const [first] = accountOptions(ledger, "", "Deleted account", false, [A.usdCard]);
    expect(first).toMatchObject({ value: A.freedomCard, frequent: true });
  });
});

describe("categoryOptions", () => {
  it("offers the side's open categories and keeps every chosen one", () => {
    const expense = values(categoryOptions(ledger, "expense", [], "en"));
    expect(expense).toContain(demoIds.tag.groceries);
    expect(expense).not.toContain(demoIds.tag.salary);
    expect(expense).not.toContain(demoIds.tag.gifts);
    const chosen = values(
      categoryOptions(ledger, "expense", [demoIds.tag.gifts, demoIds.tag.salary], "en"),
    );
    expect(chosen).toContain(demoIds.tag.gifts);
    expect(chosen).toContain(demoIds.tag.salary);
  });

  it("names a subcategory with its parent", () => {
    const options = categoryOptions(ledger, "expense", [], "en");
    expect(options.find((o) => o.value === demoIds.tag.groceries)?.label).toBe("Food › Groceries");
  });

  it("lists each subcategory under its parent", () => {
    const options = categoryOptions(ledger, "expense", [], "en");
    const food = options.findIndex((o) => o.value === demoIds.tag.food);
    const groceries = options.findIndex((o) => o.value === demoIds.tag.groceries);
    expect(options[groceries]).toMatchObject({ title: "Groceries", parent: demoIds.tag.food });
    expect(groceries).toBeGreaterThan(food);
    expect(options.slice(food + 1, groceries).every((o) => o.parent === demoIds.tag.food)).toBe(
      true,
    );
  });
});
