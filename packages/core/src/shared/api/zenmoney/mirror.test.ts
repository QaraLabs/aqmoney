import { describe, expect, it, vi } from "vite-plus/test";

import { AqMoneyError } from "#/shared/api/aqmoney/account.ts";
import type { ZenMoneySyncReport } from "#/shared/api/aqmoney/account.ts";

import { demoDiff } from "./fixture.ts";
import { mirrorPayload, ZenMoneyMirror } from "./mirror.ts";
import type { MirrorStatus, ZenMoneySyncRun } from "./mirror.ts";

const d = demoDiff(new Date(2026, 10, 18));
const sample = d.transaction?.find((t) => t.incomeInstrument !== t.outcomeInstrument);
const row = sample ?? d.transaction?.[0];
const account = d.account?.[0];
const budget = d.budget?.[0];
if (!row || !account || !budget) {
  throw new Error("the demo has a transaction, an account and a budget");
}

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

const none = {
  account: 0,
  tag: 0,
  merchant: 0,
  reminder: 0,
  reminderMarker: 0,
  transaction: 0,
  deletion: 0,
};
const report = (
  pulled: Partial<typeof none> = {},
  pushed: Partial<typeof none> = {},
): ZenMoneySyncReport => ({
  dryRun: true,
  pulled: { ...none, ...pulled },
  pushed: { ...none, ...pushed },
  skipped: 0,
});

function setup(dry: ZenMoneySyncReport | Error) {
  const published: Array<MirrorStatus> = [];
  const saved = vi.fn(async () => {});
  const record = { token: "zm", user: 777, instruments: [], behind: true };
  const subject = new ZenMoneyMirror(record, {
    client: () => {
      throw new Error("no ZenMoney calls here");
    },
    save: saved,
    publish: (status) => published.push(status),
  });
  const run = vi.fn<ZenMoneySyncRun>(async (_token, dryRun) => {
    if (dry instanceof Error) {
      throw dry;
    }
    return dryRun ? dry : { ...dry, dryRun: false };
  });
  return { subject, run, published, saved };
}

describe("catching up with ZenMoney", () => {
  it("applies changes from either side at once, and ZenMoney is no longer behind", async () => {
    const { subject, run } = setup(report({ transaction: 2 }, { tag: 1, deletion: 1 }));
    expect(await subject.catchUp(run)).toBe(true);
    expect(run.mock.calls).toEqual([
      ["zm", true],
      ["zm", false],
    ]);
    expect(subject.status).toMatchObject({ behind: false, review: false });
  });

  it("asks for a review, and applies nothing, when ZenMoney deleted something that is here", async () => {
    const { subject, run, published } = setup(report({ transaction: 3, deletion: 1 }));
    expect(await subject.catchUp(run)).toBe(false);
    expect(run.mock.calls).toEqual([["zm", true]]);
    expect(published.at(-1)?.review).toBe(true);
    await subject.level();
    expect(subject.status.review).toBe(false);
  });

  it("writes nothing when the two are in step", async () => {
    const { subject, run } = setup(report());
    expect(await subject.catchUp(run)).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("waits five minutes between catch-ups unless forced", async () => {
    const { subject, run } = setup(report());
    await subject.catchUp(run);
    await subject.catchUp(run);
    expect(run).toHaveBeenCalledTimes(1);
    await subject.catchUp(run, true);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("turns the mirror off when ZenMoney refuses the token, and keeps quiet on other failures", async () => {
    const failing = setup(new AqMoneyError(502, { error: "zenmoney_unavailable" }));
    expect(await failing.subject.catchUp(failing.run)).toBe(false);
    expect(failing.subject.status.enabled).toBe(true);

    const refused = setup(new AqMoneyError(422, { error: "zenmoney_token_rejected" }));
    expect(await refused.subject.catchUp(refused.run)).toBe(false);
    expect(refused.subject.status).toMatchObject({ enabled: false, refused: true });
    expect(refused.saved).toHaveBeenLastCalledWith(null);
  });
});
