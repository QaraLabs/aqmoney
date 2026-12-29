import { describe, expect, it, vi } from "vite-plus/test";

import { demoDiff, demoIds } from "./fixture.ts";
import { linkPlanTransaction } from "./reminders.ts";
import { createReplica } from "./replica.ts";
import { fixtureSource } from "./source.ts";

const demo = demoDiff(new Date(2026, 10, 18));
const markerId = demoIds.marker.rent2;

function existingPayment() {
  const transaction = demo.transaction?.find((row) => row.outcomeBankID === "op-1001");
  if (!transaction) {
    throw new Error("Demo bank payment is missing");
  }
  return transaction;
}

describe("linkPlanTransaction", () => {
  it("records the occurrence in one save without creating a transaction or rewriting bank details", async () => {
    const source = fixtureSource(demo);
    const push = vi.fn(source.push);
    const replica = createReplica({ ...source, push });
    await replica.sync();
    const original = existingPayment();
    const marker = demo.reminderMarker?.find((row) => row.id === markerId);
    const count = replica.collections.transaction.size;

    await linkPlanTransaction(replica, markerId, original.id);

    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith(
      {
        transaction: [{ ...original, changed: expect.any(Number), reminderMarker: markerId }],
        reminderMarker: [{ ...marker, changed: expect.any(Number), state: "processed" }],
      },
      expect.any(Number),
    );
    expect(replica.collections.transaction.size).toBe(count);
    expect(replica.collections.reminderMarker.get(markerId)?.state).toBe("processed");
  });

  it("rejects an already linked transaction or a second attempt against a pending occurrence", async () => {
    const source = fixtureSource(demo);
    const push = vi.fn(source.push);
    const replica = createReplica({ ...source, push });
    await replica.sync();
    const recorded = demo.transaction?.find((row) => row.reminderMarker === demoIds.marker.rent0);
    const another = demo.transaction?.find((row) => row.comment === "Dinner in Prague");
    if (!recorded || !another) {
      throw new Error("Demo transactions are missing");
    }

    await expect(linkPlanTransaction(replica, markerId, recorded.id)).rejects.toThrow();
    const first = linkPlanTransaction(replica, markerId, existingPayment().id);
    await expect(linkPlanTransaction(replica, markerId, another.id)).rejects.toThrow();
    await first;

    expect(push).toHaveBeenCalledTimes(1);
  });
});
