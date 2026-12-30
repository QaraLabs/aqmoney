import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { joinAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { transactionsCsv } from "./transactions-csv.ts";

const d = demoDiff(new Date(2026, 10, 18));
const instruments = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const accounts = d.account ?? [];
const tags = d.tag ?? [];
const ledger: Ledger = {
  user: (d.user ?? [])[0],
  users: d.user ?? [],
  enteredBy: () => undefined,
  currency: demoIds.instrument.KZT,
  instruments,
  accounts,
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  joined: joinAccounts(accounts),
  tags,
  tagsById: new Map(tags.map((t) => [t.id, t])),
  merchants: d.merchant ?? [],
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
  currencyOf: (id) => instruments.get(id) ?? { shortTitle: "?" },
};
const A = demoIds.account;
const name = (id: string) => ledger.accountsById.get(id)?.title;
const row = (over: Partial<Transaction>): Transaction => {
  const base = d.transaction?.[0];
  if (!base) {
    throw new Error("fixture changed");
  }
  return { ...base, tag: null, merchant: null, payee: null, comment: null, ...over };
};
const lines = (csv: string) => csv.replace(/^﻿/, "").trimEnd().split("\r\n");

describe("transactionsCsv", () => {
  it("writes an expense on its outcome side only, with the category, payee and exact amount", () => {
    const csv = transactionsCsv(
      [
        row({
          date: "2026-11-02",
          outcomeAccount: A.card,
          incomeAccount: A.card,
          outcome: 1234.5,
          income: 0,
          outcomeInstrument: demoIds.instrument.KZT,
          incomeInstrument: demoIds.instrument.KZT,
          tag: [demoIds.tag.cafe],
          payee: "Coffee, Inc",
          comment: 'Said "hi"\nthen left',
        }),
      ],
      ledger,
    );
    expect(csv.startsWith("﻿")).toBe(true);
    const [header, line] = lines(csv);
    expect(header?.split(",")).toHaveLength(10);
    expect(line).toBe(
      `2026-11-02,${name(A.card)},1234.5,KZT,,,,${ledger.tagsById.get(demoIds.tag.cafe)?.title},"Coffee, Inc","Said ""hi""\nthen left"`,
    );
  });

  it("keeps both sides of a cross-currency transfer, unconverted", () => {
    const csv = transactionsCsv(
      [
        row({
          date: "2026-11-03",
          outcomeAccount: A.card,
          incomeAccount: A.usdCard,
          outcome: 50_000,
          income: 100.25,
          outcomeInstrument: demoIds.instrument.KZT,
          incomeInstrument: demoIds.instrument.USD,
        }),
      ],
      ledger,
    );
    expect(lines(csv)[1]).toBe(
      `2026-11-03,${name(A.card)},50000,KZT,${name(A.usdCard)},100.25,USD,,,`,
    );
  });

  it("lists rows oldest first, whatever order they come in", () => {
    const csv = transactionsCsv([row({ date: "2026-11-10" }), row({ date: "2026-11-02" })], ledger);
    expect(lines(csv)[1]?.startsWith("2026-11-02")).toBe(true);
    expect(lines(csv)[2]?.startsWith("2026-11-10")).toBe(true);
  });

  it("leaves the date of an opening amount blank and lists it first", () => {
    const csv = transactionsCsv(
      [row({ date: "2026-11-02" }), row({ date: "1970-01-01", id: "opening" })],
      ledger,
    );
    expect(
      lines(csv)
        .slice(1)
        .map((line) => line.split(",")[0]),
    ).toEqual(["", "2026-11-02"]);
    expect(csv).not.toContain("1970");
  });
});
