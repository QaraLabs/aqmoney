import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { joinAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";

import { accountDeletable, accountEdits, accountFields, editedRows } from "./edit-account.ts";

const demo = demoDiff(new Date(2026, 10, 18)).account ?? [];
const wallet = demo.find((a) => a.id === demoIds.account.wallet);
if (!wallet) {
  throw new Error("fixture changed");
}
const make = (more: Partial<Account>): Account => ({
  ...wallet,
  type: "checking",
  title: "Card",
  savings: null,
  inBalance: true,
  archive: false,
  syncID: ["1234567890"],
  ...more,
});
const ledgerOf = (...accounts: Array<Account>) => ({
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  joined: joinAccounts(accounts),
  currencyOf: (id: number) => ({ shortTitle: id === wallet.instrument ? "KZT" : "USD" }),
});

describe("editing an account", () => {
  it("saves nothing when nothing changed, and leaves another app's long number as it is", () => {
    const account = make({});
    const ledger = ledgerOf(account);
    const edits = accountEdits(account, ledger);
    expect(editedRows(account, edits, ledger)).toEqual([]);
    expect(editedRows(account, { ...edits, title: " Main card " }, ledger)).toEqual([
      { ...account, title: "Main card" },
    ]);
  });

  it("takes an account set aside for loan payments out of the balance, and gives its name back", () => {
    const account = make({});
    const ledger = ledgerOf(account);
    const [aside] = editedRows(
      account,
      { ...accountEdits(account, ledger), reserved: true },
      ledger,
    );
    expect(aside).toMatchObject({ inBalance: false, savings: false });
    expect(aside?.title).toMatch(/^Card - ./);
    if (aside) {
      expect(accountEdits(aside, ledgerOf(aside))).toMatchObject({ title: "Card", reserved: true });
    }
  });

  it("renames and archives every currency of a joined account", () => {
    const main = make({});
    const usd = make({ id: "usd", title: "Card - USD", instrument: wallet.instrument + 1 });
    const ledger = ledgerOf(main, usd);
    const edits = { ...accountEdits(main, ledger), title: "Travel", archive: true };
    expect(editedRows(main, edits, ledger).map((a) => [a.title, a.archive])).toEqual([
      ["Travel", true],
      ["Travel - USD", true],
    ]);
    expect(accountFields(main, edits, ledger).reserved).toBe(false);
    expect(accountDeletable(main, ledger, { transaction: [], reminder: [] })).toBe(false);
  });
});
