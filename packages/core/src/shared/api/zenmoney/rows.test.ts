import { describe, expect, it, vi } from "vite-plus/test";

import { demoDiff } from "./fixture.ts";
import { createReplica } from "./replica.ts";
import { Rows } from "./rows.ts";
import { fixtureSource } from "./source.ts";

const setup = () => {
  const replica = createReplica(fixtureSource(demoDiff(new Date(2026, 11, 15))));
  return { replica, rows: new Rows(replica.collections.transaction) };
};

describe("Rows", () => {
  it("has nothing until the first sync, then one list for everyone until a row changes", async () => {
    const { replica, rows } = setup();
    const reader = vi.fn();
    rows.subscribe(reader);
    expect(rows.all()).toBeUndefined();

    await replica.sync();
    expect(reader).toHaveBeenCalled();
    const list = rows.all();
    expect(list?.length).toBeGreaterThan(0);
    expect(rows.all()).toBe(list);
  });

  it("shows a save before the server answers it, and leaves the other rows as they were", async () => {
    const { replica, rows } = setup();
    await replica.sync();
    const [first, second] = rows.all() ?? [];
    if (!first || !second) {
      throw new Error("The demo has transactions");
    }
    const reader = vi.fn();
    rows.subscribe(reader);

    const saving = replica.save({ transaction: [{ ...first, comment: "lunch" }] });
    expect(reader).toHaveBeenCalled();
    expect(rows.one(first.id)?.comment).toBe("lunch");
    expect(rows.all()?.find((t) => t.id === first.id)?.comment).toBe("lunch");
    expect(rows.all()).toContain(second);

    await saving;
    expect(rows.one(first.id)?.comment).toBe("lunch");
  });

  it("keeps nothing once the reader signed out", async () => {
    const { replica, rows } = setup();
    await replica.sync();
    expect(rows.all()?.length).toBeGreaterThan(0);

    replica.dispose();
    expect(rows.all() ?? []).toHaveLength(0);
  });
});
