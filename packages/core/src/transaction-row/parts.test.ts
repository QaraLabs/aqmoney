import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { joinAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";
import { m } from "#/shared/i18n/messages.js";

import { transactionParts } from "./parts.ts";

const d = demoDiff(new Date(2026, 10, 18));
const accounts = d.account ?? [];
const ledger: Ledger = {
  user: (d.user ?? [])[0],
  users: d.user ?? [],
  enteredBy: () => undefined,
  currency: demoIds.instrument.KZT,
  instruments: new Map(),
  accounts,
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  joined: joinAccounts(accounts),
  tags: [],
  tagsById: new Map(),
  merchants: [],
  merchantsById: new Map(),
  currencyOf: () => ({ shortTitle: "?" }),
};
const A = demoIds.account;
const exchange = (d.transaction ?? []).find(
  (t) => t.outcomeAccount === A.freedomCard && t.incomeAccount === A.usdCard,
)!;

describe("transactionParts of a joined account", () => {
  it("reads a move between its currencies as an exchange on the account", () => {
    expect(transactionParts(exchange, ledger)).toMatchObject({
      label: m.tx_exchange(),
      account: "Freedom Card",
    });
  });

  it("names the account, not its currency, in a transfer with another one", () => {
    expect(transactionParts({ ...exchange, outcomeAccount: A.card }, ledger)).toMatchObject({
      label: m.tx_transfer(),
      account: "Kaspi Gold → Freedom Card",
    });
  });
});
