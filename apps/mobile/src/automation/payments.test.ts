import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { toUnits } from "@aqmoney/core/lib/money.ts";
import { demoDiff, demoIds } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";
import { joinAccounts } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { cardKey } from "./match.ts";
import { judge, paymentAmount, paymentTransaction, paymentValues } from "./payments.ts";
import type { Payment } from "./payments.ts";

const d = demoDiff(new Date(2026, 10, 18));
const byId = <T extends { id: PropertyKey }>(rows: ReadonlyArray<T> = []) =>
  new Map(rows.map((row) => [row.id, row] as [T["id"], T]));
const user = d.user?.[0];
if (!user) {
  throw new Error("the demo has a user");
}
const instruments = byId(d.instrument);
const companies = byId(d.company);
const ledger: Ledger = {
  user,
  users: [user],
  enteredBy: () => undefined,
  currency: demoIds.instrument.KZT,
  instruments,
  accounts: d.account ?? [],
  accountsById: byId(d.account),
  joined: joinAccounts(d.account ?? []),
  tags: d.tag ?? [],
  tagsById: byId(d.tag),
  merchants: d.merchant ?? [],
  merchantsById: byId(d.merchant),
  currencyOf: (id) => instruments.get(id) ?? { shortTitle: "?" },
};
const { KZT, USD } = demoIds.instrument;
const T = demoIds.tag;

let next = 0;
const payment = (over: Partial<Payment> = {}): Payment => {
  next += 1;
  return {
    id: `00000000-0000-4000-8000-${String(next).padStart(12, "0")}`,
    account: demoIds.account.card,
    state: "new",
    standsFor: null,
    source: "wallet",
    kind: "expense",
    amount: "1 850,00",
    currency: "₸",
    merchant: "Starbucks",
    card: "",
    cardDigits: "",
    date: "2026-11-18",
    created: 1_800_000_000,
    ...over,
  };
};
const kzt = (amount: number) => ({ units: toUnits(amount), instrument: KZT });
const row = (from: Payment, over: Partial<Transaction> = {}, amount = 1850): Transaction => {
  const built = paymentTransaction(from, kzt(amount), [], ledger);
  if (!built) {
    throw new Error("the account exists");
  }
  return { ...built, ...over };
};
/** The same purchase as the bank brought it. */
const posted = (id: string, date = "2026-11-18", over: Partial<Transaction> = {}) =>
  row(payment(), { id, date, payee: "TOO STARBUCKS", ...over });
const types = (payments: Array<Payment>, transactions: Array<Transaction> = []) =>
  judge(payments, transactions, ledger, { companies }).map((verdict) => verdict.type);

describe("paymentAmount", () => {
  it.each([
    ["1 850,00", "₸", 1850, KZT],
    ["5,000.00", "KZT", 5000, KZT],
    ["3 490", "ТГ", 3490, KZT],
    ["5.50", "US$", 5.5, USD],
    ["5.50", "$", 5.5, USD],
  ])("reads %s %s", (amount, currency, units, instrument) => {
    expect(paymentAmount(payment({ amount, currency }), ledger)).toEqual({
      units: toUnits(units),
      instrument,
    });
  });

  it("reads an amount even before an account is matched", () => {
    expect(
      paymentAmount(payment({ account: "", amount: "1 850,00", currency: "₸" }), ledger),
    ).toEqual(kzt(1850));
  });

  it("takes three digits after a lone mark for thousands", () => {
    expect(paymentAmount(payment({ amount: "5,000" }), ledger)).toEqual(kzt(5000));
    expect(paymentAmount(payment({ amount: "5.000" }), ledger)).toEqual(kzt(5000));
  });

  it("does not guess", () => {
    expect(paymentAmount(payment({ amount: "" }), ledger)).toBeNull();
    expect(paymentAmount(payment({ amount: "0" }), ledger)).toBeNull();
    expect(paymentAmount(payment({ currency: "" }), ledger)).toBeNull();
    expect(paymentAmount(payment({ currency: "XXX" }), ledger)).toBeNull();
  });
});

describe("judge", () => {
  it("records a plain payment", () => {
    expect(types([payment()])).toEqual(["record"]);
  });

  it("matches an auto-queued payment by card name and deduplicates Wallet + bank alert", () => {
    const kaspiWallet = payment({ account: "", card: "Kaspi Gold" });
    const kaspiAlert = payment({
      account: "",
      source: "bank",
      card: "Kaspi.kz",
      amount: "1850",
      created: 1_800_000_020,
    });
    const verdicts = judge([kaspiWallet, kaspiAlert], [], ledger, { companies });
    expect(verdicts).toMatchObject([
      { type: "record", account: demoIds.account.card },
      { type: "same" },
    ]);
  });

  it("asks the reader once for an unrecognised card, then records automatically once linked", () => {
    const unknown = payment({ account: "", card: "Mystery Card" });
    expect(judge([unknown], [], ledger, { companies })).toMatchObject([
      { type: "check", account: null, reason: "account" },
    ]);
    const links = new Map([[cardKey("Mystery Card"), demoIds.account.card]]);
    expect(judge([unknown], [], ledger, { companies, links })).toMatchObject([
      { type: "record", account: demoIds.account.card },
    ]);
  });

  it("records two equal purchases as two", () => {
    expect(types([payment(), payment({ created: 1_800_003_600 })])).toEqual(["record", "record"]);
  });

  it("asks about an automation that ran twice for one tap", () => {
    expect(types([payment(), payment({ created: 1_800_000_005 })])).toEqual([
      "record",
      "duplicate",
    ]);
  });

  it("takes Wallet's payment and the bank's alert for one, each alert once", () => {
    const wallet = payment();
    const alert = payment({ source: "bank", amount: "1850", created: 1_800_000_020 });
    expect(types([alert, wallet])).toEqual(["record", "same"]);
    const second = payment({ source: "bank", created: 1_800_000_040 });
    expect(types([wallet, alert, second])).toEqual(["record", "same", "record"]);
    // the pair holds once it is recorded, and an hour later it is another purchase
    const done = [wallet, { ...alert, state: "settled" as const }].map((p) =>
      p === wallet ? { ...p, state: "recorded" as const } : p,
    );
    expect(types([...done, second], [row(wallet)])).toEqual(["record"]);
    expect(types([wallet, { ...alert, created: 1_800_003_600 }])).toEqual(["record", "record"]);
  });

  it("asks when the purchase is already in the list, and not about another account's or day's", () => {
    expect(types([payment()], [posted("typed")])).toEqual(["duplicate"]);
    expect(types([payment()], [posted("late", "2026-11-20")])).toEqual(["duplicate"]);
    expect(types([payment()], [posted("before", "2026-11-17")])).toEqual(["record"]);
    expect(types([payment()], [posted("gone", "2026-11-18", { deleted: true })])).toEqual([
      "record",
    ]);
    const cash = demoIds.account.wallet;
    expect(
      types(
        [payment()],
        [posted("cash", "2026-11-18", { incomeAccount: cash, outcomeAccount: cash })],
      ),
    ).toEqual(["record"]);
  });

  it("asks when the bank brings one that is already recorded, one row for each", () => {
    const first = payment({ state: "recorded" });
    const second = payment({ state: "recorded", created: 1_800_003_600 });
    const mine = [row(first), row(second)];
    expect(types([first, second], mine)).toEqual([]);
    expect(types([first, second], [...mine, posted("b1")])).toEqual(["duplicate"]);
    expect(types([first, second], [...mine, posted("b1"), posted("b2")])).toEqual([
      "duplicate",
      "duplicate",
    ]);
    // the reader kept the bank's: it stands for that purchase, and the next one is another
    const merged = { ...first, state: "settled" as const, standsFor: "b1" };
    expect(types([merged, payment({ created: 1_800_003_600 })], [posted("b1")])).toEqual([
      "record",
    ]);
    // decided, or deleted by the reader
    expect(types([{ ...first, state: "settled" }], [row(first), posted("b1")])).toEqual([]);
    expect(types([first], [row(first, { deleted: true }), posted("b1")])).toEqual([]);
  });

  it("leaves refunds, transfers, other currencies and what cannot be read to the reader", () => {
    for (const [over, reason] of [
      [{ kind: "refund" }, "refund"],
      [{ kind: "transfer" }, "transfer"],
      [{ currency: "$" }, "currency"],
      [{ amount: "" }, "amount"],
    ] as const) {
      expect(judge([payment(over)], [], ledger)).toMatchObject([{ type: "check", reason }]);
    }
  });
});

describe("paymentTransaction", () => {
  it("is the payment's own expense", () => {
    const p = payment();
    expect(row(p)).toMatchObject({
      id: p.id,
      outcome: 1850,
      income: 0,
      outcomeAccount: p.account,
      payee: "Starbucks",
      originalPayee: "Starbucks",
      merchant: null,
      tag: null,
      created: p.created,
    });
  });

  it("takes the payee and the category the reader gave that wording before", () => {
    const before = row(payment({ merchant: "YANDEX*4121" }), {
      merchant: demoIds.merchant.yandexGo,
      payee: "Yandex Go",
      tag: [T.taxi],
    });
    const again = paymentTransaction(
      payment({ merchant: "Yandex 4121" }),
      kzt(2000),
      [before],
      ledger,
    );
    expect(again).toMatchObject({ merchant: demoIds.merchant.yandexGo, tag: [T.taxi] });
    // another shop gets no category from it
    expect(paymentTransaction(payment(), kzt(2000), [before], ledger)?.tag).toBeNull();
  });
});

it("opens the form on what is known", () => {
  expect(paymentValues(payment({ currency: "$", amount: "5.50" }), ledger, "en")).toMatchObject({
    kind: "expense",
    amount: "5.5",
    currency: String(USD),
    charged: "",
    account: demoIds.account.card,
    payee: "payee:Starbucks",
    date: "2026-11-18",
  });
  expect(paymentValues(payment({ kind: "refund" }), ledger, "en").kind).toBe("income");
});
