import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { toUnits } from "#/lib/money.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { buildTransaction } from "#/shared/api/zenmoney/transactions.ts";

import { repeatableEntries } from "./repeat";

const today = new Date(2026, 10, 18);
const d = demoDiff(today);
const instruments = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const ledger: Ledger = {
  user: (d.user ?? [])[0]!,
  users: d.user ?? [],
  enteredBy: () => undefined,
  currency: demoIds.instrument.KZT,
  instruments,
  accounts: d.account ?? [],
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  tags: d.tag ?? [],
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  merchants: d.merchant ?? [],
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
  currencyOf: (id) => instruments.get(id) ?? { shortTitle: "?" },
};
const card = ledger.accountsById.get(demoIds.account.card)!;

const row = (amount: number, date: string, payee: string) =>
  buildTransaction(
    {
      kind: "expense",
      account: card,
      amount: { units: toUnits(amount), instrument: demoIds.instrument.KZT },
      tags: [demoIds.tag.taxi],
      date,
      merchant: null,
      payee,
    },
    { user: 1, now: 0, id: `${amount}-${date}-${payee}` },
  );

describe("repeatableEntries", () => {
  const history = [
    row(110, "2026-11-01", "Avtobys"),
    row(110, "2026-11-17", "Avtobys"),
    row(110, "2026-11-16", "Avtobys"),
    row(2500, "2026-11-10", "Yandex"),
    row(2500, "2026-11-11", "Yandex"),
    row(900, "2026-11-11", "Once"),
  ];
  const find = (units: number | null) =>
    repeatableEntries(history, ledger, { kind: "expense", units, today }, 3).map(
      (t) => `${t.payee} ${t.date}`,
    );

  it("offers habits, most used first, as their latest row", () => {
    expect(find(null)).toEqual(["Avtobys 2026-11-17", "Yandex 2026-11-11"]);
  });

  it("keeps to the typed amount", () => {
    expect(find(toUnits(2500))).toEqual(["Yandex 2026-11-11"]);
    expect(find(toUnits(900))).toEqual([]);
  });
});
