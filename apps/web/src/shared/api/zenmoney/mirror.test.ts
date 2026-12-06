import { describe, expect, it } from "vite-plus/test";

import { demoDiff } from "./fixture";
import { mirrorPayload } from "./mirror";

const d = demoDiff(new Date(2026, 10, 18));
const sample = d.transaction?.find((t) => t.incomeInstrument !== t.outcomeInstrument);
const row = sample ?? d.transaction?.[0];
const account = d.account?.[0];
const budget = d.budget?.[0];
if (!row || !account || !budget)
  throw new Error("the demo has a transaction, an account and a budget");

// the server's currencies, and ZenMoney's: the same codes under other ids
const server = [
  { id: 1, shortTitle: "USD" },
  { id: 2, shortTitle: "KZT" },
];
const mirror = {
  user: 777,
  instruments: [
    { id: 501, code: "USD" },
    { id: 502, code: "KZT" },
  ],
};

describe("rows for ZenMoney", () => {
  it("writes the ZenMoney user and maps every instrument field by currency code", () => {
    const { payload, skipped } = mirrorPayload(
      {
        transaction: [
          {
            ...row,
            incomeInstrument: 1,
            outcomeInstrument: 2,
            opIncomeInstrument: 2,
            opOutcomeInstrument: null,
          },
        ],
        account: [{ ...account, instrument: 2 }],
      },
      mirror,
      server,
    );
    expect(skipped).toBe(0);
    expect(payload.transaction?.[0]).toMatchObject({
      id: row.id,
      user: 777,
      incomeInstrument: 501,
      outcomeInstrument: 502,
      opIncomeInstrument: 502,
      opOutcomeInstrument: null,
    });
    expect(payload.account?.[0]).toMatchObject({ user: 777, instrument: 502 });
  });

  it("skips a row whose currency ZenMoney lacks, and counts it", () => {
    const unknownHere = { ...row, incomeInstrument: 9, outcomeInstrument: 9 };
    const unknownThere = { ...row, incomeInstrument: 1, outcomeInstrument: 1 };
    const { payload, skipped } = mirrorPayload(
      { transaction: [unknownHere, unknownThere] },
      { ...mirror, instruments: [{ id: 502, code: "KZT" }] },
      server,
    );
    expect(skipped).toBe(2);
    expect(payload.transaction).toBeUndefined();
  });

  it("sends deletions and budgets, and nothing else", () => {
    const { payload } = mirrorPayload(
      {
        budget: [budget],
        deletion: [{ id: "gone", object: "merchant", user: 1, stamp: 5 }],
        user: d.user,
        instrument: d.instrument,
      },
      mirror,
      server,
    );
    expect(payload.budget?.[0]).toMatchObject({ tag: budget.tag, date: budget.date, user: 777 });
    expect(payload.deletion).toEqual([{ id: "gone", object: "merchant", user: 777, stamp: 5 }]);
    expect(Object.keys(payload).sort()).toEqual(["budget", "deletion"]);
  });
});
