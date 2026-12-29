import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "./fixture.ts";
import { diffResponseSchema } from "./schema.ts";
import { serviceIds } from "./service.ts";
import { fixtureSource } from "./source.ts";

/** Exact amount in 1/10000 units, computed independently of `#/lib/money`. */
function units(n: number): bigint {
  const s = String(n);
  expect(s).not.toMatch(/e/i);
  const [int = "0", frac = ""] = s.split(".");
  expect(frac.length).toBeLessThanOrEqual(4);
  return BigInt(int + frac.padEnd(4, "0"));
}

const has = (rows: ReadonlyArray<{ id: unknown }>, id: unknown) => rows.some((r) => r.id === id);

describe.each([
  ["mid-month", new Date(2026, 10, 18)],
  ["first of a month", new Date(2026, 2, 1)],
  ["end of a long month", new Date(2026, 0, 31)],
])("demo dataset on %s", (_, now) => {
  const d = demoDiff(now);
  const instruments = d.instrument ?? [];
  const accounts = d.account ?? [];
  const tags = d.tag ?? [];
  const transactions = d.transaction ?? [];
  const markers = d.reminderMarker ?? [];
  const reminders = d.reminder ?? [];

  it("parses with the response schema unchanged", () => {
    expect(diffResponseSchema.parse(structuredClone(d))).toEqual(d);
  });

  it("is dated around now, with a year of history before the last two months", () => {
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const dates = transactions.map((t) => t.date).sort();
    expect(dates.at(-1)).toBe(today);
    const age = (date: string) => (now.getTime() - new Date(date).getTime()) / 86_400_000;
    expect(age(dates[0] ?? today)).toBeGreaterThan(365);
    expect(age(dates[0] ?? today)).toBeLessThan(15 * 31);
  });

  it("keeps references and shapes consistent", () => {
    for (const t of tags) {
      expect(t.parent === null || tags.find((p) => p.id === t.parent)?.parent === null).toBe(true);
    }
    for (const a of accounts) {
      expect(has(instruments, a.instrument)).toBe(true);
    }
    expect(accounts.filter((a) => a.type === "debt")).toHaveLength(1);

    for (const t of transactions) {
      const inAcc = accounts.find((a) => a.id === t.incomeAccount);
      const outAcc = accounts.find((a) => a.id === t.outcomeAccount);
      expect(inAcc && outAcc).toBeTruthy();
      expect(t.income >= 0 && t.outcome >= 0 && t.income + t.outcome > 0).toBe(true);
      if (t.incomeAccount === t.outcomeAccount) {
        expect(t.income === 0 || t.outcome === 0).toBe(true);
      } else {
        expect(t.income > 0 && t.outcome > 0).toBe(true);
      }
      expect(inAcc?.instrument).toBe(t.incomeInstrument);
      expect(outAcc?.instrument).toBe(t.outcomeInstrument);
      expect((t.tag ?? []).every((id) => has(tags, id))).toBe(true);
      if (t.reminderMarker !== null) {
        expect(markers.find((m) => m.id === t.reminderMarker)?.state).toBe("processed");
      }
    }
    for (const m of markers) {
      expect(has(reminders, m.reminder)).toBe(true);
      expect(transactions.some((t) => t.reminderMarker === m.id)).toBe(m.state === "processed");
    }
    for (const b of d.budget ?? []) {
      expect(b.date.endsWith("-01")).toBe(true);
      expect(b.tag === null || has(tags, b.tag)).toBe(true);
    }
    for (const del of d.deletion ?? []) {
      expect(has(d.merchant ?? [], del.id)).toBe(false);
    }
  });

  it("follows ZenMoney's balance rule on every account", () => {
    for (const a of accounts) {
      let sum = a.type === "loan" || a.type === "deposit" ? 0n : units(a.startBalance);
      for (const t of transactions) {
        if (t.deleted) {
          continue;
        }
        if (t.incomeAccount === a.id) {
          sum += units(t.income);
        }
        if (t.outcomeAccount === a.id) {
          sum -= units(t.outcome);
        }
      }
      expect(sum, a.title).toBe(units(a.balance));
    }
  });

  it("covers what the screens need: savings, foreign currencies, a cross-currency transfer, a service reminder", () => {
    expect(accounts.some((a) => a.savings && a.type === "deposit")).toBe(true);
    expect(accounts.some((a) => a.instrument === demoIds.instrument.USDT)).toBe(true);
    expect(transactions.some((t) => t.incomeInstrument !== t.outcomeInstrument)).toBe(true);
    const savings = accounts.filter((a) => a.savings);
    expect(new Set(savings.map((a) => a.instrument)).size).toBeGreaterThanOrEqual(3);
    const saved = new Set(savings.map((a) => a.id));
    // a withdrawal from savings and interest on a savings account that is not a deposit
    expect(
      transactions.some(
        (t) => saved.has(t.outcomeAccount ?? "") && !saved.has(t.incomeAccount ?? ""),
      ),
    ).toBe(true);
    expect(
      transactions.some(
        (t) => t.tag?.[0] === demoIds.tag.interest && t.incomeAccount !== demoIds.account.deposit,
      ),
    ).toBe(true);
    // the accounts panel's cases: an open loan, a loan paid off and archived at zero, an archived card
    const byId = new Map(accounts.map((a) => [a.id, a]));
    expect(byId.get(demoIds.account.loan)).toMatchObject({ type: "loan", archive: false });
    expect(byId.get(demoIds.account.loan)?.balance).toBeLessThan(0);
    expect(byId.get(demoIds.account.oldLoan)).toMatchObject({
      type: "loan",
      archive: true,
      balance: 0,
    });
    expect(byId.get(demoIds.account.oldCard)).toMatchObject({
      type: "ccard",
      archive: true,
      balance: 0,
    });
    const ids = serviceIds(reminders, accounts);
    expect([...ids.reminders]).toEqual([demoIds.reminder.service]);
    expect([...ids.accounts]).toEqual([demoIds.account.service]);
  });
});

describe("demo source", () => {
  it("answers a push with the accounts whose balance it changed, as ZenMoney does", async () => {
    const d = demoDiff(new Date(2026, 10, 18));
    const source = fixtureSource(d);
    const card = (d.account ?? []).find((a) => a.id === demoIds.account.card);
    const original = (d.transaction ?? []).find(
      (t) => t.outcomeAccount === demoIds.account.card && t.incomeAccount === t.outcomeAccount,
    );
    if (!card || !original) {
      throw new Error("fixture changed");
    }

    // an expense on the card, raised by 100
    const edited = { ...original, outcome: original.outcome + 100 };
    const answer = await source.push({ transaction: [edited] }, d.serverTimestamp);
    expect(answer.transaction).toEqual([edited]);
    expect(answer.account?.map((a) => [a.id, a.balance])).toEqual([[card.id, card.balance - 100]]);

    // deleting it gives the whole amount back
    const deleted = await source.push(
      { transaction: [{ ...edited, deleted: true }] },
      answer.serverTimestamp,
    );
    expect(units(deleted.account?.[0]?.balance ?? 0)).toBe(
      units(card.balance) + units(original.outcome),
    );
  });
});
