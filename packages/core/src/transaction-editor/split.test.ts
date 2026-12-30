import { describe, expect, it } from "vite-plus/test";

import { money, toUnits } from "#/lib/money.ts";
import { buildTransaction } from "#/shared/api/zenmoney/transactions.ts";

import { canSplit, splitTransaction } from "./split.ts";

const KZT = 1;
const USD = 2;
const account = { id: "acc", instrument: KZT };
const purchase = {
  ...buildTransaction(
    {
      kind: "expense",
      account,
      amount: money(1000, KZT),
      original: money(3, USD),
      tags: ["food"],
      date: "2026-11-03",
    },
    { user: 1, now: 100, id: "orig" },
  ),
  qrCode: "t=20261103T2003&s=1000.00",
  outcomeBankID: "bank-1",
};
let next = 0;
const context = { now: 200, id: () => `part-${++next}` };

describe("split", () => {
  it("keeps the remainder on the original and makes a row per part", () => {
    expect(canSplit(purchase)).toBe(true);
    const result = splitTransaction(
      purchase,
      { category: "food", comment: "" },
      [
        { amount: toUnits(300), category: "home", comment: "soap" },
        { amount: toUnits(100.5), category: "", comment: "" },
      ],
      context,
    );
    if (!result.ok) {
      throw new Error(result.problem);
    }
    const [kept, soap, rest] = result.rows;
    expect(kept).toMatchObject({
      id: "orig",
      outcome: 599.5,
      tag: ["food"],
      outcomeBankID: "bank-1",
    });
    expect(soap).toMatchObject({
      outcome: 300,
      tag: ["home"],
      comment: "soap",
      source: "split",
      qrCode: purchase.qrCode,
      outcomeBankID: null,
      created: 200,
    });
    expect(rest).toMatchObject({ outcome: 100.5, tag: null });
    // the dollars are shared in proportion and still add up to the original's
    const dollars = result.rows.map((r) => toUnits(r.opOutcome ?? 0));
    expect(dollars.reduce((a, b) => a + b, 0)).toBe(toUnits(3));
    expect(soap?.opOutcome).toBe(0.9);
  });

  it("keeps the first part on the original when two or more parts cover the exact total", () => {
    const result = splitTransaction(
      purchase,
      { category: "ignored", comment: "" },
      [
        { amount: toUnits(400), category: "food", comment: "toffee, chocolate" },
        { amount: toUnits(350), category: "cats", comment: "litter" },
        { amount: toUnits(250), category: "drinks", comment: "cola" },
      ],
      context,
    );
    if (!result.ok) {
      throw new Error(result.problem);
    }
    expect(result.rows).toHaveLength(3);
    const [kept, cats, drinks] = result.rows;
    expect(kept).toMatchObject({
      id: "orig",
      outcome: 400,
      tag: ["food"],
      comment: "toffee, chocolate",
      outcomeBankID: "bank-1",
    });
    expect(cats).toMatchObject({
      outcome: 350,
      tag: ["cats"],
      comment: "litter",
      source: "split",
      outcomeBankID: null,
    });
    expect(drinks).toMatchObject({
      outcome: 250,
      tag: ["drinks"],
      comment: "cola",
      source: "split",
    });
    const dollars = result.rows.map((r) => toUnits(r.opOutcome ?? 0));
    expect(dollars.reduce((a, b) => a + b, 0)).toBe(toUnits(3));
  });

  it("refuses parts that leave nothing on the original unless 2+ parts match the exact total", () => {
    expect(
      splitTransaction(purchase, { category: "", comment: "" }, [
        { amount: toUnits(1000), category: "", comment: "" },
      ]),
    ).toMatchObject({ ok: false, problem: "exceeds-total" });
    expect(
      splitTransaction(purchase, { category: "", comment: "" }, [
        { amount: toUnits(600), category: "", comment: "" },
        { amount: toUnits(500), category: "", comment: "" },
      ]),
    ).toMatchObject({ ok: false, problem: "exceeds-total" });
    expect(
      splitTransaction(purchase, { category: "", comment: "" }, [
        { amount: 0, category: "", comment: "" },
      ]),
    ).toMatchObject({ ok: false, problem: "amount-not-positive", part: 1 });
  });
});
