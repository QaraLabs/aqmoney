// Categories (ZenMoney tags). At most one parent level.
import { useLiveQuery } from "@tanstack/react-db";
import { useMutation } from "@tanstack/react-query";

import { fromUnits, toUnits } from "#/lib/money.ts";

import { referrersOf, rewriteReferences } from "./references.ts";
import type { Referrers } from "./references.ts";
import { deletionRow } from "./replica.ts";
import type { Budget, DiffPayload, Tag } from "./schema.ts";
import { liveResult, toRows, useCollections, useReplica } from "./session.ts";

export type { Tag };

export function useTags() {
  const collections = useCollections();
  return liveResult(
    useLiveQuery({
      query: (q) => (collections ? q.from({ t: collections.tag }) : undefined),
    }),
  );
}

export function useSaveTag() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Tag | ReadonlyArray<Tag>) => replica().save({ tag: toRows(rows) }),
  });
}

/**
 * Deletes a category, and its subcategories with it, in one save: every transaction and planned operation that
 * used one of them loses that tag (an operation left with no tag is uncategorised) and keeps everything else. Their
 * budgets go with them. Refused as a whole, it is undone as a whole.
 */
export function useDeleteTag() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (tag: Tag) => {
      const r = replica();
      return r.save(planTagDeletion(tag, r.collections.tag.toArray, referrersOf(r.collections)));
    },
  });
}

/** Merges `source` into `target` in one save (see `planTagMerge`). */
export function useMergeTag() {
  const replica = useReplica();
  return useMutation({
    mutationFn: ({ source, target }: { readonly source: Tag; readonly target: Tag }) => {
      const r = replica();
      const { tag, budget } = r.collections;
      return r.save(
        planTagMerge(source, target, tag.toArray, referrersOf(r.collections), budget.toArray),
      );
    },
  });
}

/** The subcategories of a category. */
export const childrenOf = (tag: Pick<Tag, "id">, tags: ReadonlyArray<Tag>): Array<Tag> =>
  tags.filter((t) => t.parent === tag.id);

/** The category and its subcategories: what deleting it removes. */
export const deletedWith = (tag: Tag, tags: ReadonlyArray<Tag>): Array<Tag> => [
  tag,
  ...childrenOf(tag, tags),
];

/**
 * Whether `source` can be merged into `target`: another category that is not one of its own subcategories (those
 * go with it). A category with subcategories hands them to the target, so the target must be top-level: ZenMoney
 * nests one level only.
 */
export function canMergeInto(source: Tag, target: Tag, tags: ReadonlyArray<Tag>): boolean {
  if (target.id === source.id || target.parent === source.id) {
    return false;
  }
  return target.parent === null || childrenOf(source, tags).length === 0;
}

const nonEmpty = (ids: ReadonlyArray<string>): Array<string> | null =>
  ids.length > 0 ? [...ids] : null;

/** The save that deletes a category and its subcategories (see `useDeleteTag`). */
export function planTagDeletion(
  tag: Tag,
  tags: ReadonlyArray<Tag>,
  referrers: Referrers,
): DiffPayload {
  const removed = deletedWith(tag, tags);
  const ids = new Set(removed.map((t) => t.id));
  return {
    ...rewriteReferences(referrers, (row) =>
      row.tag?.some((id) => ids.has(id))
        ? { tag: nonEmpty(row.tag.filter((id) => !ids.has(id))) }
        : undefined,
    ),
    deletion: removed.map((t) => deletionRow("tag", t.id, t.user)),
  };
}

/**
 * The save that merges `source` into `target`: every transaction and planned operation tagged `source` is tagged
 * `target` in its place (once, if it already had both), `source`'s subcategories move under `target`, its monthly
 * budgets are added to `target`'s (see `mergedBudgets`), and `source` is deleted; ZenMoney drops its own budget rows
 * with it.
 */
export function planTagMerge(
  source: Tag,
  target: Tag,
  tags: ReadonlyArray<Tag>,
  referrers: Referrers,
  budgets: ReadonlyArray<Budget>,
): DiffPayload {
  if (!canMergeInto(source, target, tags)) {
    throw new Error(`Category ${source.id} cannot be merged into ${target.id}`);
  }
  const children = childrenOf(source, tags).map((t) => ({ ...t, parent: target.id }));
  const payload: DiffPayload = {
    ...rewriteReferences(referrers, (row) =>
      row.tag?.includes(source.id)
        ? { tag: [...new Set(row.tag.map((id) => (id === source.id ? target.id : id)))] }
        : undefined,
    ),
    ...budgetRows(mergedBudgets(source.id, target.id, budgets)),
    deletion: [deletionRow("tag", source.id, source.user)],
  };
  if (children.length > 0) {
    payload.tag = children;
  }
  return payload;
}

const budgetRows = (rows: Array<Budget>): Pick<DiffPayload, "budget"> =>
  rows.length > 0 ? { budget: rows } : {};

const carries = (amount: number, lock: boolean) => amount !== 0 || lock;

/**
 * `target`'s budget rows with `source`'s added, month by month and side by side. A month only `source` budgeted is
 * moved to `target` as it was. Where both did, the amounts add up and the side keeps `target`'s lock: both locked or
 * both unlocked, the result is exactly the two plans together (unlocked, the planned operations now tagged `target`
 * count once each); mixed, a locked `target` leaves out what `source`'s planned operations added, and an unlocked
 * `target` adds them on top of `source`'s typed limit. An empty unlocked side of `source` carries nothing.
 */
export function mergedBudgets(
  source: string,
  target: string,
  budgets: ReadonlyArray<Budget>,
): Array<Budget> {
  const targets = new Map(budgets.flatMap((b) => (b.tag === target ? [[b.date, b]] : [])));
  const out: Array<Budget> = [];
  for (const from of budgets) {
    if (from.tag !== source) {
      continue;
    }
    if (!carries(from.outcome, from.outcomeLock) && !carries(from.income, from.incomeLock)) {
      continue;
    }
    const into = targets.get(from.date);
    if (!into) {
      out.push({ ...from, tag: target });
      continue;
    }
    out.push({
      ...into,
      outcome: fromUnits(toUnits(into.outcome) + toUnits(from.outcome)),
      income: fromUnits(toUnits(into.income) + toUnits(from.income)),
    });
  }
  return out;
}

/** A new category; `parent` must be a top-level category. */
export function buildTag(
  input: {
    readonly title: string;
    readonly parent?: string | null;
    /** Shown on income, on expenses, or both. */
    readonly income?: boolean;
    readonly expense?: boolean;
  },
  context: { readonly user: number; readonly now?: number; readonly id?: string },
): Tag {
  const income = input.income ?? false;
  const expense = input.expense ?? !income;
  return {
    id: context.id ?? crypto.randomUUID(),
    user: context.user,
    changed: context.now ?? Math.floor(Date.now() / 1000),
    title: input.title.trim(),
    parent: input.parent ?? null,
    icon: null,
    picture: null,
    color: null,
    showIncome: income,
    showOutcome: expense,
    budgetIncome: income,
    budgetOutcome: expense,
    required: null,
    archive: false,
    staticId: null,
  };
}
