import { describe, expect, it } from "vite-plus/test";

import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import { toUnits } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import { buildRateTable } from "@aqmoney/core/lib/rates.ts";
import { demoDiff, demoIds } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";
import { buildTransaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { yearWrapped } from "./wrapped.ts";
import type { CardOf, WrappedCard } from "./wrapped.ts";

const d = demoDiff(new Date(2026, 10, 18));
const { KZT } = demoIds.instrument;
const demoCard = d.account?.find((a) => a.id === demoIds.account.card);
if (!demoCard) {
  throw new Error("the demo has a card");
}
const card = { ...demoCard, balance: 1_000_000 };
const accounts = [card];

let n = 0;
function row(
  date: string,
  amount: number,
  payee: string,
  tag: string = demoIds.tag.taxi,
  kind: "expense" | "income" = "expense",
): Transaction {
  n += 1;
  return buildTransaction(
    {
      kind,
      account: card,
      amount: { units: toUnits(amount), instrument: KZT },
      tags: [tag],
      date,
      merchant: null,
      payee,
    },
    { user: 1, now: 0, id: `t${n}` },
  );
}

const ctx = (today: string): AnalyticsContext => ({
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  merchantsById: new Map(),
  rates: buildRateTable({
    base: KZT,
    instruments: d.instrument ?? [],
    days: [],
    maxAgeDays: 7,
    today,
  }),
  monthStartDay: 1,
});

function wrap(transactions: ReadonlyArray<Transaction>, today: string, first = "2025-01") {
  const wrapped = yearWrapped({
    transactions,
    accounts,
    year: 2026,
    today,
    first: monthSchema.parse(first),
    ctx: ctx(today),
  });
  const find = <K extends WrappedCard["kind"]>(kind: K) =>
    wrapped.cards.find((c): c is CardOf<K> => c.kind === kind);
  return { wrapped, find };
}

describe("yearWrapped", () => {
  it("compares a running year with the same days of the one before", () => {
    const { wrapped, find } = wrap(
      [
        row("2025-03-01", 1000, "Shop"),
        row("2025-11-01", 9000, "Shop"), // after today's day a year ago
        row("2026-02-01", 1500, "Shop"),
      ],
      "2026-06-30",
    );
    expect(wrapped.partial).toBe(true);
    expect(find("total")?.expenseChange).toBe(0.5);
    expect(find("total")?.incomeChange).toBeNull();
    expect(find("total")?.kept.units).toBe(toUnits(-1500));
  });

  it("compares with nothing when the year before was not recorded from its start", () => {
    const rows = [row("2025-11-01", 1000, "Shop"), row("2026-02-01", 5000, "Shop")];
    const { find } = wrap(rows, "2027-01-05", "2025-11");
    expect(find("total")?.expenseChange).toBeNull();
    expect(find("category")?.previousShare).toBeNull();
  });

  it("names the place gone to most, not the one paid most", () => {
    const rent = ["01", "02", "03"].map((month) => row(`2026-${month}-01`, 100_000, "Landlord"));
    const coffee = ["01", "02", "03", "04"].map((day) => row(`2026-01-${day}`, 1000, "Coffee"));
    const { find } = wrap([...rent, ...coffee], "2027-05-01");
    expect(find("payee")).toMatchObject({
      payee: "Coffee",
      visits: 4,
      average: { units: toUnits(1000) },
    });
    expect(find("purchase")?.payee).toBe("Landlord");
  });

  it("ranks whole months only, without the running one and the ledger's first", () => {
    const spent = { "01": 1, "02": 300, "03": 900, "04": 200, "05": 500, "06": 2 };
    const rows = Object.entries(spent).map(([month, amount]) =>
      row(`2026-${month}-03`, amount, "Shop"),
    );
    const months = wrap(rows, "2026-06-10", "2026-01").find("months");
    expect(months?.busiest.month).toBe("2026-03");
    expect(months?.quietest.month).toBe("2026-04");
  });

  it("counts the whole months more was earned than spent in, out of all with an income", () => {
    const earned = { "01": 9, "02": 500, "03": 500, "04": 800, "05": 500, "06": 900 };
    const spent = { "02": 300, "03": 700, "04": 200, "05": 400 };
    const { find } = wrap(
      [
        ...Object.entries(earned).map(([month, amount]) =>
          row(`2026-${month}-02`, amount, "Work", demoIds.tag.salary, "income"),
        ),
        ...Object.entries(spent).map(([month, amount]) => row(`2026-${month}-03`, amount, "Shop")),
      ],
      "2026-06-10",
      "2026-01",
    );
    const bloom = find("bloom");
    expect(bloom?.all).toHaveLength(12);
    expect([bloom?.kept, bloom?.whole]).toEqual([3, 4]);
    expect(bloom?.best.month).toBe("2026-04");
  });

  it("finds the weekday bought on most and the longest run without a purchase", () => {
    // twenty Fridays from 2 January, one Monday, then nothing until 9 June
    const fridays = Array.from({ length: 20 }, (_, i) =>
      row(new Date(Date.UTC(2026, 0, 2 + i * 7)).toISOString().slice(0, 10), 100, "Shop"),
    );
    const { find } = wrap([...fridays, row("2026-01-05", 100, "Shop")], "2026-06-09");
    const habits = find("habits");
    expect(new Date(`${habits?.weekday}T12:00:00`).getDay()).toBe(5);
    expect(habits?.purchases).toBe(20);
    expect(habits?.quiet).toEqual({ from: "2026-05-16", to: "2026-06-09", days: 25 });
  });

  it("reads net worth at both ends of the year", () => {
    const worth = wrap(
      [
        row("2026-02-01", 500_000, "Work", demoIds.tag.salary, "income"),
        row("2026-03-01", 200_000, "Shop"),
        row("2027-01-10", 50_000, "Shop"),
      ],
      "2027-02-01",
    ).find("worth");
    expect(worth?.opening.date).toBe("2025-12-31");
    expect(worth?.closing.date).toBe("2026-12-31");
    expect(worth?.closing.total.units).toBe(toUnits(1_050_000));
    expect(worth?.change.units).toBe(toUnits(300_000));
    expect(worth?.savings).toBeNull();
  });

  it("leaves out what the data does not support, and has nothing for an empty year", () => {
    expect(wrap([row("2026-02-01", 100, "Shop")], "2027-01-05").wrapped.cards.map((c) => c.kind)) //
      .toEqual(["total", "category", "purchase", "worth"]);
    expect(wrap([row("2025-02-01", 100, "Shop")], "2027-01-05").wrapped.cards).toEqual([]);
  });
});
