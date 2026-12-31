import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { toUnits } from "@aqmoney/core/lib/money.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Company } from "@aqmoney/core/shared/api/zenmoney/companies.ts";
import { demoDiff, demoIds } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";
import { joinAccounts } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";

import { cardKey, eligibleCardAccounts, matchAccount, resolveCurrencySide } from "./match.ts";
import type { MatchContext } from "./match.ts";

const base = demoDiff(new Date(2026, 10, 18));
const user = base.user?.[0];
if (!user) {
  throw new Error("the demo has a user");
}
const { KZT, USD } = demoIds.instrument;
const instruments = new Map((base.instrument ?? []).map((i) => [i.id, i]));

const makeAccount = (over: Partial<Account> & { id: string; title: string }): Account => ({
  changed: 1_800_000_000,
  user: user.id,
  role: null,
  instrument: KZT,
  company: null,
  type: "ccard",
  syncID: null,
  balance: 100_000,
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
  ...over,
});

// Synthetic multi-bank portfolio covering single-currency cards, multi-currency joined cards,
// deposits, loans, and cash sharing the same banks.
const accounts: ReadonlyArray<Account> = [
  makeAccount({ id: "acc-kaspi", title: "Kaspi Gold", company: 15_416, syncID: ["1111", "2222"] }),
  makeAccount({
    id: "acc-kaspi-loan",
    title: "Kaspi Loan",
    company: 15_416,
    type: "loan",
    inBalance: false,
  }),
  makeAccount({ id: "acc-forte", title: "Forte Blue", company: 15_473, syncID: ["3333"] }),
  makeAccount({
    id: "acc-forte-dep",
    title: "Mortgage reserve",
    company: 15_473,
    type: "deposit",
    savings: true,
  }),
  makeAccount({ id: "acc-freedom", title: "Super Card", company: 15_492, syncID: ["4444"] }),
  makeAccount({
    id: "acc-freedom-usd",
    title: "Super Card · USD",
    company: 15_492,
    instrument: USD,
    balance: 0,
  }),
  makeAccount({
    id: "acc-freedom-dep",
    title: "Piggy Bank",
    company: 15_492,
    type: "deposit",
    savings: true,
  }),
  makeAccount({ id: "acc-bcc", title: "BCC PAY", company: 15_361, syncID: ["5555"] }),
  makeAccount({ id: "acc-halyk", title: "Halyk Bank", company: 15_445, syncID: ["6666"] }),
  makeAccount({ id: "acc-cash", title: "Cash", type: "cash" }),
  makeAccount({
    id: "acc-archived",
    title: "Old Card",
    company: 15_452,
    syncID: ["7777"],
    archive: true,
  }),
];

const ledger: Ledger = {
  user,
  users: [user],
  enteredBy: () => undefined,
  currency: KZT,
  instruments,
  accounts: accounts.filter((a) => !a.archive),
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  joined: joinAccounts(accounts),
  tags: base.tag ?? [],
  tagsById: new Map((base.tag ?? []).map((t) => [t.id, t])),
  merchants: base.merchant ?? [],
  merchantsById: new Map((base.merchant ?? []).map((m) => [m.id, m])),
  currencyOf: (id) => instruments.get(id) ?? { shortTitle: "?" },
};

const bankNames = new Map<number, string>([
  [15_361, "Банк ЦентрКредит"],
  [15_416, "Kaspi Bank"],
  [15_445, "Halyk Bank"],
  [15_473, "ForteBank"],
  [15_492, "Freedom Finance Bank"],
]);

const companies = new Map<number, Company>([
  [
    15_492,
    {
      id: 15_492,
      changed: 1_800_000_000,
      title: "Freedom Finance Bank",
      fullTitle: "Freedom Bank Kazakhstan JSC",
      www: "bankffin.kz",
      country: 1,
      countryCode: "KZ",
      deleted: false,
    },
  ],
]);

const ctx: MatchContext = { bankNames, companies };

const match = (card: string, cardDigits = "", over: Partial<MatchContext> = {}) =>
  matchAccount({ account: "", card, cardDigits }, ledger, { ...ctx, ...over })?.id ?? null;

describe("eligibleCardAccounts", () => {
  it("keeps only active payment cards and collapses joined multi-currency sides", () => {
    expect(eligibleCardAccounts(ledger).map((a) => a.id)).toEqual([
      "acc-kaspi",
      "acc-forte",
      "acc-freedom",
      "acc-bcc",
      "acc-halyk",
    ]);
  });
});

describe("matchAccount", () => {
  it("matches every Wallet pass style to the right card without guessing deposits or loans", () => {
    expect(match("Kaspi Gold")).toBe("acc-kaspi");
    expect(match("#bccpay")).toBe("acc-bcc");
    expect(match("Blue")).toBe("acc-forte");
    expect(match("Freedom Deposit Card")).toBe("acc-freedom");
    expect(match("Halyk Bonus")).toBe("acc-halyk");
  });

  it("matches by last four digits in syncID even when the card name is unfamiliar", () => {
    expect(match("Travel Card", "4444")).toBe("acc-freedom");
    expect(match("Visa •••• 3333")).toBe("acc-forte");
    expect(match("Card (5555)")).toBe("acc-bcc");
    expect(match("Corporate 2222")).toBe("acc-kaspi");
    // archived cards are never matched
    expect(match("Old Card", "7777")).toBeNull();
  });

  it("matches bank notification app/title labels and Cyrillic/Latin names", () => {
    expect(match("Kaspi.kz")).toBe("acc-kaspi");
    expect(match("Freedom SuperApp")).toBe("acc-freedom");
    expect(match("ForteBank")).toBe("acc-forte");
    expect(match("Bank CenterCredit")).toBe("acc-bcc");
    expect(match("Каспи Голд")).toBe("acc-kaspi");
    expect(match("Халык")).toBe("acc-halyk");
  });

  it("prefers a remembered card link over heuristic matching", () => {
    const links = new Map([[cardKey("My Travel Pass"), "acc-halyk"]]);
    expect(match("My Travel Pass", "", { links })).toBe("acc-halyk");
  });

  it("refuses to guess when two cards in the same bank tie or the card is unknown", () => {
    const twoKaspi = [
      ...accounts,
      makeAccount({ id: "acc-kaspi-red", title: "Kaspi Red", company: 15_416, syncID: ["8888"] }),
    ];
    const ambigLedger: Ledger = {
      ...ledger,
      accounts: twoKaspi.filter((a) => !a.archive),
      accountsById: new Map(twoKaspi.map((a) => [a.id, a])),
      joined: joinAccounts(twoKaspi),
    };
    // generic bank name ties between Kaspi Gold and Kaspi Red
    expect(
      matchAccount({ account: "", card: "Kaspi.kz", cardDigits: "" }, ambigLedger, ctx),
    ).toBeNull();
    // specific card name or last four digits resolves cleanly
    expect(
      matchAccount({ account: "", card: "Kaspi Red", cardDigits: "" }, ambigLedger, ctx)?.id,
    ).toBe("acc-kaspi-red");
    expect(
      matchAccount({ account: "", card: "Kaspi.kz", cardDigits: "8888" }, ambigLedger, ctx)?.id,
    ).toBe("acc-kaspi-red");
    // unknown label or generic word returns null
    expect(match("Payment Method")).toBeNull();
    expect(match("")).toBeNull();
  });
});

describe("resolveCurrencySide", () => {
  it("picks a joined currency side only when that side holds enough balance", () => {
    const freedom = ledger.accountsById.get("acc-freedom");
    if (!freedom) {
      throw new Error("missing test account");
    }
    // USD side has 0 balance → keep base KZT account so the reader confirms the converted charge
    expect(resolveCurrencySide(freedom, { units: toUnits(5.5), instrument: USD }, ledger).id).toBe(
      "acc-freedom",
    );

    const fundedUsd = accounts.map((a) => (a.id === "acc-freedom-usd" ? { ...a, balance: 50 } : a));
    const fundedLedger: Ledger = {
      ...ledger,
      accounts: fundedUsd.filter((a) => !a.archive),
      accountsById: new Map(fundedUsd.map((a) => [a.id, a])),
      joined: joinAccounts(fundedUsd),
    };
    expect(
      resolveCurrencySide(freedom, { units: toUnits(5.5), instrument: USD }, fundedLedger).id,
    ).toBe("acc-freedom-usd");
  });
});
