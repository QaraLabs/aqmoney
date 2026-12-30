// Deleting and merging categories and payees: the rewrite each plans, and the one diff it sends.
import { describe, expect, it } from "vite-plus/test";
import { z } from "zod/mini";

import { demoDiff, demoIds } from "./fixture.ts";
import { planMerchantDeletion, planMerchantMerge } from "./merchants.ts";
import { referrersOf } from "./references.ts";
import type { Referrers } from "./references.ts";
import { createReplica } from "./replica.ts";
import { diffResponseSchema } from "./schema.ts";
import type { Merchant, Tag, Transaction } from "./schema.ts";
import { zenmoneySource } from "./source.ts";
import { buildBudget } from "./budgets.ts";
import { canMergeInto, mergedBudgets, planTagDeletion, planTagMerge } from "./tags.ts";

const d = demoDiff(new Date(2026, 10, 18));
const tags = d.tag ?? [];
const merchants = d.merchant ?? [];
const budgets = d.budget ?? [];
const T = demoIds.tag;
const M = demoIds.merchant;
const referrers: Referrers = {
  transaction: d.transaction ?? [],
  reminder: d.reminder ?? [],
  reminderMarker: d.reminderMarker ?? [],
};

function tag(id: string): Tag {
  const found = tags.find((t) => t.id === id);
  if (!found) {
    throw new Error(`fixture has tag ${id}`);
  }
  return found;
}
function merchant(id: string): Merchant {
  const found = merchants.find((m) => m.id === id);
  if (!found) {
    throw new Error(`fixture has merchant ${id}`);
  }
  return found;
}
const first = live(referrers.transaction)[0];
if (!first) {
  throw new Error("fixture has transactions");
}
const base: Transaction = first;
const only = (transaction: Array<Transaction>): Referrers => ({
  transaction,
  reminder: [],
  reminderMarker: [],
});
const requestSchema = z.extend(diffResponseSchema, { currentClientTimestamp: z.number() });

function live(rows: ReadonlyArray<Transaction>): Array<Transaction> {
  return rows.filter((t) => !t.deleted);
}
const sorted = (values: ReadonlyArray<string> = []) =>
  [...values].sort((a, b) => a.localeCompare(b));
const tagged = (rows: ReadonlyArray<{ tag: Array<string> | null }>, id: string) =>
  rows.filter((row) => row.tag?.includes(id));

describe("category deletion", () => {
  it("removes the category and its subcategories from every live row, and deletes them", () => {
    const plan = planTagDeletion(tag(T.home), tags, referrers);
    const removed: Array<string> = [T.home, T.rent, T.utilities, T.household];
    expect(sorted(plan.deletion?.map((row) => `${row.object} ${row.id}`))).toEqual(
      sorted(removed.map((id) => `tag ${id}`)),
    );
    const expected = live(referrers.transaction).filter((t) =>
      t.tag?.some((id) => removed.includes(id)),
    );
    expect(expected.length).toBeGreaterThan(0);
    expect(sorted(plan.transaction?.map((t) => t.id))).toEqual(sorted(expected.map((t) => t.id)));
    for (const t of plan.transaction ?? []) {
      expect(t.tag?.some((id) => removed.includes(id)) ?? false).toBe(false);
      // a row left with no tag is uncategorised, never an empty list
      expect(t.tag).not.toEqual([]);
      // nothing but the tag changes
      const before = referrers.transaction.find((row) => row.id === t.id);
      expect({ ...t, tag: before?.tag }).toEqual(before);
    }
    // the rent and iCloud (Utilities) reminders and their occurrences lose the tag too
    expect(sorted(plan.reminder?.map((r) => r.id))).toEqual(
      sorted([demoIds.reminder.rent, demoIds.reminder.icloud]),
    );
    expect(plan.reminderMarker?.length).toBe(
      tagged(referrers.reminderMarker, T.rent).length +
        tagged(referrers.reminderMarker, T.utilities).length,
    );
    // categories are not rewritten: their subcategories are deleted with them
    expect(plan.tag).toBeUndefined();
  });

  it("keeps a row's other tags", () => {
    const plan = planTagDeletion(
      tag(T.coffee),
      tags,
      only([{ ...base, tag: [T.coffee, T.leisure] }]),
    );
    expect(plan.transaction?.[0]?.tag).toEqual([T.leisure]);
  });

  it("leaves soft-deleted transactions alone", () => {
    const plan = planTagDeletion(
      tag(T.coffee),
      tags,
      only([{ ...base, tag: [T.coffee], deleted: true }]),
    );
    expect(plan.transaction).toBeUndefined();
  });
});

const row = (tag: string, month: string, outcome: number, outcomeLock: boolean) => ({
  ...buildBudget({ month, tag }, { user: demoIds.user, now: 0 }),
  outcome,
  outcomeLock,
});

describe("category merge", () => {
  it("retags every row once, moves subcategories, and deletes the source", () => {
    const plan = planTagMerge(
      tag(T.cafe),
      tag(T.coffee),
      tags,
      only([{ ...base, tag: [T.cafe, T.coffee] }]),
      [],
    );
    expect(plan.transaction?.[0]?.tag).toEqual([T.coffee]);
    expect(plan.deletion?.map((row) => row.id)).toEqual([T.cafe]);

    const top = planTagMerge(tag(T.transport), tag(T.food), tags, referrers, budgets);
    expect(sorted(top.tag?.map((t) => `${t.id} ${t.parent}`))).toEqual(
      sorted([`${T.fuel} ${T.food}`, `${T.taxi} ${T.food}`]),
    );
    for (const t of top.transaction ?? []) {
      expect(t.tag).not.toContain(T.transport);
    }
    expect(top.transaction?.length ?? 0).toBe(
      tagged(live(referrers.transaction), T.transport).length,
    );
  });

  it("adds the source's budgets to the target's, month by month", () => {
    const rows = [
      row(T.cafe, "2026-10", 20_000, true),
      row(T.coffee, "2026-10", 5000.5, true),
      row(T.cafe, "2026-11", 15_000, true),
      // nothing typed and nothing locked: carries nothing
      row(T.cafe, "2026-12", 0, false),
      row(T.groceries, "2026-10", 60_000, true),
    ];
    expect(
      mergedBudgets(T.cafe, T.coffee, rows).map((b) => [b.tag, b.date, b.outcome, b.outcomeLock]),
    ).toEqual([
      [T.coffee, "2026-10-01", 25_000.5, true],
      [T.coffee, "2026-11-01", 15_000, true],
    ]);
    // in the plan, with the source's own rows left to the deletion
    const plan = planTagMerge(tag(T.cafe), tag(T.coffee), tags, only([]), rows);
    expect(plan.budget?.every((b) => b.tag === T.coffee)).toBe(true);
    // the demo's unlocked rent budget comes from its plan, which moves with the reminder
    const rent = planTagMerge(tag(T.rent), tag(T.utilities), tags, referrers, budgets);
    expect(rent.reminder?.[0]?.tag).toEqual([T.utilities]);
    expect(rent.budget ?? []).toEqual([]);
  });

  it("offers only targets that keep one level of nesting", () => {
    // not itself, not one of its own subcategories
    expect(canMergeInto(tag(T.food), tag(T.food), tags)).toBe(false);
    expect(canMergeInto(tag(T.food), tag(T.groceries), tags)).toBe(false);
    // its subcategories would end up two levels down
    expect(canMergeInto(tag(T.food), tag(T.taxi), tags)).toBe(false);
    expect(canMergeInto(tag(T.food), tag(T.transport), tags)).toBe(true);
    // a subcategory, or a category without any, merges anywhere
    expect(canMergeInto(tag(T.coffee), tag(T.taxi), tags)).toBe(true);
    expect(canMergeInto(tag(T.gifts), tag(T.taxi), tags)).toBe(true);
    expect(() => planTagMerge(tag(T.food), tag(T.taxi), tags, referrers, budgets)).toThrow();
  });
});

describe("payee deletion and merge", () => {
  it("unlinks the payee's rows and keeps its name as their payee text", () => {
    const plan = planMerchantDeletion(merchant(M.magnum), referrers);
    const linked = live(referrers.transaction).filter((t) => t.merchant === M.magnum);
    expect(plan.transaction?.length).toBe(linked.length);
    for (const t of plan.transaction ?? []) {
      expect(t.merchant).toBeNull();
      const before = linked.find((row) => row.id === t.id);
      expect(t.payee).toBe(before?.payee ?? "Magnum");
    }
    expect(plan.deletion).toEqual([
      { id: M.magnum, object: "merchant", user: demoIds.user, stamp: 0 },
    ]);
  });

  it("relinks rows to the target, renaming a payee text that was the source's name", () => {
    const rows = [
      { ...base, id: "a", merchant: M.coffeeBoom, payee: "Coffee Boom" },
      { ...base, id: "b", merchant: M.coffeeBoom, payee: null },
      { ...base, id: "c", merchant: M.coffeeBoom, payee: "COFFEE BOOM 0042" },
      { ...base, id: "d", merchant: M.yandexGo, payee: "Yandex Go" },
    ];
    const plan = planMerchantMerge(merchant(M.coffeeBoom), merchant(M.magnum), only(rows));
    expect(plan.transaction?.map((t) => [t.id, t.merchant, t.payee])).toEqual([
      ["a", M.magnum, "Magnum"],
      ["b", M.magnum, "Magnum"],
      ["c", M.magnum, "COFFEE BOOM 0042"],
    ]);
    expect(plan.deletion?.map((row) => row.id)).toEqual([M.coffeeBoom]);
  });
});

describe("the write path", () => {
  it("sends the rewrite and the deletion in one diff, then rolls all of it back when refused", async () => {
    const bodies: Array<z.infer<typeof requestSchema>> = [];
    let refuse = false;
    const fetch: typeof globalThis.fetch = async (_input, init) => {
      const body = requestSchema.parse(
        JSON.parse(typeof init?.body === "string" ? init.body : "null"),
      );
      bodies.push(body);
      if (refuse) {
        return new Response(JSON.stringify({ error: { message: "no" } }), { status: 400 });
      }
      // a pull gets the demo account; a push is echoed back, as ZenMoney answers it
      const { currentClientTimestamp: _clock, serverTimestamp: _cursor, ...rows } = body;
      const answer = bodies.length === 1 ? d : { ...rows, serverTimestamp: d.serverTimestamp + 1 };
      return new Response(JSON.stringify(answer), { status: 200 });
    };
    const replica = createReplica(zenmoneySource("token", { fetch, retries: 0 }));
    await replica.sync();

    const { tag: shownTags, budget, transaction } = replica.collections;
    const plan = planTagMerge(
      tag(T.taxi),
      tag(T.fuel),
      tags,
      referrersOf(replica.collections),
      budget.toArray,
    );
    await replica.save(plan);
    const push = bodies[1];
    expect(push?.deletion?.map((row) => [row.object, row.id])).toEqual([["tag", T.taxi]]);
    expect(push?.transaction?.length).toBe(tagged(live(referrers.transaction), T.taxi).length);
    expect(push?.transaction?.every((t) => t.tag?.includes(T.fuel))).toBe(true);
    // stamped by the engine, and the clock it sends covers every stamp
    for (const t of push?.transaction ?? []) {
      expect(t.changed).toBeLessThanOrEqual(push?.currentClientTimestamp ?? 0);
    }
    expect(replica.get("tag").has(T.taxi)).toBe(false);
    expect(replica.list("budget").some((b) => b.tag === T.taxi)).toBe(false);
    expect(tagged(live(replica.list("transaction")), T.taxi)).toEqual([]);
    expect(tagged(live(transaction.toArray), T.taxi)).toEqual([]);

    refuse = true;
    const before = live(transaction.toArray);
    const deletion = planTagDeletion(
      tag(T.fuel),
      shownTags.toArray,
      referrersOf(replica.collections),
    );
    const refused = replica.save(deletion);
    // shown at once, as one change
    expect(shownTags.has(T.fuel)).toBe(false);
    expect(tagged(live(transaction.toArray), T.fuel)).toEqual([]);
    await expect(refused).rejects.toThrow();
    expect(replica.get("tag").has(T.fuel)).toBe(true);
    expect(shownTags.has(T.fuel)).toBe(true);
    expect(live(transaction.toArray)).toEqual(before);
  });
});
