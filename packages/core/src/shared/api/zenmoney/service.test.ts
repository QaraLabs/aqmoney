import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "./fixture.ts";
import type { Account, DiffPayload, Reminder } from "./schema.ts";
import {
  assertNoServiceWrite,
  isServiceReminder,
  serviceIds,
  ServiceDataWriteError,
} from "./service.ts";

const d = demoDiff(new Date(2026, 10, 18));
const reminder = (
  id: string,
  account: string,
  income: number,
  comment: string | null,
): Reminder => {
  const base = d.reminder?.[0];
  if (!base) {
    throw new Error("fixture has reminders");
  }
  return {
    ...base,
    id,
    incomeAccount: account,
    outcomeAccount: account,
    income,
    outcome: 0,
    comment,
  };
};
const account = (id: string, balance: number): Account => {
  const base = d.account?.[0];
  if (!base) {
    throw new Error("fixture has accounts");
  }
  return { ...base, id, balance };
};

const fixtureRow = <T extends { id: string }>(
  rows: ReadonlyArray<T> | undefined,
  id: string,
): T => {
  const row = rows?.find((r) => r.id === id);
  if (!row) {
    throw new Error(`fixture has ${id}`);
  }
  return row;
};

describe("service data of other clients", () => {
  it("detects service reminders and the accounts only they use", () => {
    expect(isServiceReminder(reminder("a", "x", 1, '{"type":"goals","payload":{}}'))).toBe(true);
    expect(isServiceReminder(reminder("b", "x", 1, "rent"))).toBe(false);
    expect(isServiceReminder(reminder("c", "x", 5000, '{"type":"x"}'))).toBe(false);
    expect(isServiceReminder(reminder("d", "x", 1, "{broken"))).toBe(false);
    expect(isServiceReminder(reminder("e", "x", 1, '{"type":5}'))).toBe(false);
    const ids = serviceIds(
      [
        reminder("a", "svc", 1, '{"type":"goals"}'),
        reminder("b", "card", 1, '{"type":"goals"}'),
        reminder("c", "card", 100, null),
      ],
      [account("svc", 0), account("card", 0), account("other", 5)],
    );
    expect([...ids.reminders]).toEqual(["a", "b"]);
    // card is also used by a regular reminder, so it is the user's own
    expect([...ids.accounts]).toEqual(["svc"]);
  });

  it("refuses any write that touches them", () => {
    const ids = serviceIds(d.reminder ?? [], d.account ?? []);
    const markers = new Map((d.reminderMarker ?? []).map((m) => [m.id, m]));
    const serviceReminder = fixtureRow(d.reminder, demoIds.reminder.service);
    const serviceMarker = fixtureRow(d.reminderMarker, demoIds.marker.service);
    const serviceAccount = fixtureRow(d.account, demoIds.account.service);
    const transaction = fixtureRow(
      d.transaction,
      `60000000-0000-4000-8000-${"4".padStart(12, "0")}`,
    );
    const user = 1;
    const refused: Array<DiffPayload> = [
      { reminder: [{ ...serviceReminder, comment: '{"type":"settings"}' }] },
      // a new reminder shaped like service data
      { reminder: [{ ...serviceReminder, id: "new" }] },
      { reminderMarker: [{ ...serviceMarker, state: "processed" }] },
      { account: [{ ...serviceAccount, title: "Mine now" }] },
      { transaction: [{ ...transaction, incomeAccount: serviceAccount.id }] },
      { deletion: [{ id: serviceReminder.id, object: "reminder", user, stamp: 0 }] },
      { deletion: [{ id: serviceMarker.id, object: "reminderMarker", user, stamp: 0 }] },
      { deletion: [{ id: serviceAccount.id, object: "account", user, stamp: 0 }] },
    ];
    for (const changes of refused) {
      expect(() => assertNoServiceWrite(changes, ids, markers)).toThrow(ServiceDataWriteError);
    }
    const regular = fixtureRow(d.reminder, demoIds.reminder.rent);
    expect(() =>
      assertNoServiceWrite(
        {
          reminder: [{ ...regular, comment: "rent" }],
          transaction: [{ ...transaction, comment: "fine" }],
          deletion: [{ id: demoIds.marker.rent2, object: "reminderMarker", user, stamp: 0 }],
        },
        ids,
        markers,
      ),
    ).not.toThrow();
  });
});
