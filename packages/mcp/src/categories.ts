// Categories, merchants, institutions and help: list_categories, upsert_categories,
// upsert_merchant, search_merchants and search_financial_institutions, and deleting both.
import { randomUUID } from "node:crypto";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as Entities from "@aqmoney/engine/sync/entities.ts";
import {
  absent,
  batch,
  creationRequest,
  decode,
  fail,
  Flag,
  NoArguments,
  pageOf,
  paging,
  Text,
} from "./arguments.ts";
import { kinds } from "./Ledger.ts";
import type { Call } from "./Ledger.ts";
import { merchantByName } from "./transactions.ts";
import { byName, compare, normalize, rank, ranks, words } from "./text.ts";

// ---- list_categories ----

const categoryOut = (tag: Entities.Tag) => ({
  id: tag.id,
  name: tag.title,
  parentId: tag.parent,
  isIncome: tag.showIncome,
  isExpense: tag.showOutcome,
  isArchived: tag.archive,
  budgetIncome: tag.budgetIncome,
  budgetOutcome: tag.budgetOutcome,
  isRequired: tag.required,
  icon: tag.icon ?? undefined,
  color: tag.color ?? undefined,
});

/** Parents before children; the sort is stable, so each group keeps its order. */
const parentsFirst = (
  a: { readonly parent: string | null },
  b: { readonly parent: string | null },
) => Number(a.parent !== null) - Number(b.parent !== null);

const noArguments = decode(NoArguments);

export const listCategories = Effect.fnUntraced(function* (call: Call, args: unknown) {
  yield* noArguments(args);
  const tags = [...(yield* call.tags).values()]
    .sort(
      byName(
        (tag) => tag.title,
        (a, b) => compare(a.id, b.id),
      ),
    )
    .sort(parentsFirst);
  // Which category ZenMoney uses for balance corrections is not known; this server makes none.
  return { data: tags.map(categoryOut), balanceAdjustmentCategoryId: null };
});

// ---- upsert_categories ----

const categoriesArguments = decode(
  Schema.Struct({
    requestId: absent(Text),
    categories: absent(
      Schema.Array(
        Schema.Struct({
          id: absent(Text),
          name: absent(Text),
          parentId: absent(Text),
          isIncome: absent(Flag),
          isExpense: absent(Flag),
          isArchived: absent(Flag),
          budgetIncome: absent(Flag),
          budgetOutcome: absent(Flag),
          isRequired: absent(Flag),
          icon: absent(Text),
          color: absent(Schema.Finite),
        }),
      ),
    ),
  }),
);

export const upsertCategories = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* categoriesArguments(args);
  const items = yield* batch("categories", input.categories, true);
  const requestId = yield* creationRequest(
    input.requestId,
    items.filter((item) => item.id === undefined).length,
  );
  // The tree as the batch leaves it.
  const after = new Map(yield* call.tags);
  const results: Array<{ readonly status: string; readonly id: string }> = [];
  const written: Array<Entities.Tag> = [];
  for (const [i, item] of items.entries()) {
    const path = `categories[${i}]`;
    const id = item.id === undefined ? call.requestId(requestId, "tag", i) : (item.id ?? "");
    const stored = after.get(id);
    if (item.id === undefined) {
      if (stored !== undefined || (yield* call.tombstoned("tag", id))) {
        results.push({ status: stored !== undefined ? "already_exists" : "already_deleted", id });
        continue;
      }
      for (const key of ["name", "isIncome", "isExpense"] as const) {
        if (item[key] === undefined) {
          return yield* fail(`${path}.${key}: required to create a category`);
        }
      }
    } else if (stored === undefined) {
      return yield* fail(`${path}.id: unknown category ${id}`);
    }
    const base = stored ?? { ...Entities.newTag, id, user: call.space };
    const title = item.name === undefined ? base.title : (item.name ?? "").trim();
    if (title === "") {
      return yield* fail(`${path}.name: must not be empty`);
    }
    const parent = item.parentId === undefined ? base.parent : item.parentId;
    if (parent === id) {
      return yield* fail(`${path}.parentId: a category cannot be its own parent`);
    }
    const showIncome = item.isIncome === undefined ? base.showIncome : (item.isIncome ?? false);
    const showOutcome = item.isExpense === undefined ? base.showOutcome : (item.isExpense ?? false);
    const icon = item.icon === undefined ? base.icon : item.icon === null ? null : item.icon.trim();
    if (icon === "") {
      return yield* fail(`${path}.icon: must not be empty`);
    }
    const tag: Entities.Tag = {
      ...base,
      title,
      parent,
      showIncome,
      showOutcome,
      archive: item.isArchived === undefined ? base.archive : (item.isArchived ?? false),
      // ZenMoney's budget flags for a new category are not known; ours follow the shown sides unless set.
      budgetIncome:
        item.budgetIncome === undefined
          ? stored === undefined
            ? showIncome
            : base.budgetIncome
          : (item.budgetIncome ?? false),
      budgetOutcome:
        item.budgetOutcome === undefined
          ? stored === undefined
            ? showOutcome
            : base.budgetOutcome
          : (item.budgetOutcome ?? false),
      required: item.isRequired === undefined ? base.required : item.isRequired,
      icon,
      color: item.color === undefined ? base.color : item.color,
      changed: call.now,
    };
    after.set(id, tag);
    written.push(tag);
    results.push({ status: stored === undefined ? "created" : "updated", id });
  }
  // Two levels: a parent is a top-level category. Only the batch's own categories are checked,
  // and against the final tree: one a diff client left odd must not block unrelated writes.
  const parents = new Set([...after.values()].flatMap((tag) => tag.parent ?? []));
  for (const tag of new Set(written.map((tag) => after.get(tag.id) ?? tag))) {
    if (tag.parent === null) {
      continue;
    }
    const parent = after.get(tag.parent);
    if (parent === undefined) {
      return yield* fail(`category ${tag.id}: unknown parent ${tag.parent}`);
    }
    if (parents.has(tag.id)) {
      return yield* fail(
        `category ${tag.id} has subcategories; move them in the same batch before moving it under ${parent.id}`,
      );
    }
    if (parent.parent !== null) {
      return yield* fail(
        `category ${tag.id}: parent ${parent.id} is a subcategory; only two levels exist`,
      );
    }
  }
  yield* call.push({ tag: written.toSorted(parentsFirst) });
  const saved = yield* call.tags;
  return {
    results: results.map((result) => {
      const tag = saved.get(result.id);
      return tag === undefined ? result : { ...result, category: categoryOut(tag) };
    }),
  };
});

// ---- upsert_merchant ----

const merchantArguments = decode(Schema.Struct({ id: absent(Text), name: absent(Text) }));

export const upsertMerchant = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* merchantArguments(args);
  const name = words(input.name ?? "").join(" ");
  if (name === "") {
    return yield* fail("name: must not be empty");
  }
  const stored = input.id ? (yield* call.merchants).get(input.id) : undefined;
  if (input.id && stored === undefined) {
    return yield* fail(`id: unknown merchant ${input.id}`);
  }
  const existing = yield* merchantByName(call, name);
  if (existing !== undefined && existing.id !== stored?.id) {
    if (stored !== undefined) {
      return yield* fail(`name: merchant ${existing.id} already has it`);
    }
    return { status: "already_exists", merchant: { id: existing.id, name: existing.title } };
  }
  const base = stored ?? { ...Entities.newMerchant, id: randomUUID(), user: call.space };
  yield* call.push({ merchant: [{ ...base, title: name, changed: call.now }] });
  return { status: stored ? "updated" : "created", merchant: { id: base.id, name } };
});

// ---- delete ----

export const deleteCategories = Effect.fnUntraced(function* (
  call: Call,
  ids: ReadonlyArray<string>,
) {
  const tags = yield* call.tags;
  const results = [];
  for (const [i, id] of ids.entries()) {
    const live = tags.has(id);
    if (!live && !(yield* call.tombstoned("tag", id))) {
      return yield* fail(`categoryIds[${i}]: unknown category ${id}`);
    }
    results.push({ id, status: live ? "deleted" : "already_deleted" });
  }
  yield* call.push({
    deletion: results.flatMap(({ id, status }) =>
      status === "deleted" ? { object: "tag", id } : [],
    ),
  });
  return results;
});

export const deleteMerchants = Effect.fnUntraced(function* (
  call: Call,
  ids: ReadonlyArray<string>,
) {
  const results = [];
  for (const [i, id] of ids.entries()) {
    const merchant = (yield* call.merchants).get(id);
    if (merchant === undefined) {
      if (!(yield* call.tombstoned("merchant", id))) {
        return yield* fail(`merchantIds[${i}]: unknown merchant ${id}`);
      }
      results.push({ id, status: "already_deleted" });
      continue;
    }
    // Deleting clears the payee of what names the merchant, so it is unlinked first and keeps the
    // name as its payee text, as the app does.
    const unlinked = <T extends { readonly payee: string | null }>(row: T) => ({
      ...row,
      merchant: null,
      payee: row.payee ?? merchant.title,
      changed: call.now,
    });
    const linked = yield* call.where(kinds.transaction, "merchant", [id]);
    yield* call.push({
      transaction: linked.filter((row) => !row.deleted).map(unlinked),
      reminder: (yield* call.where(kinds.reminder, "merchant", [id])).map(unlinked),
      reminderMarker: (yield* call.where(kinds.reminderMarker, "merchant", [id])).map(unlinked),
    });
    yield* call.push({ deletion: [{ object: "merchant", id }] });
    results.push({ id, status: "deleted" });
  }
  return results;
});

// ---- search_merchants ----

const searchArguments = decode(
  Schema.Struct({
    query: absent(Text),
    countryCode: absent(Text),
    limit: absent(Schema.Int),
    cursor: absent(Text),
  }),
);

interface MerchantHit {
  readonly merchantId: string | null;
  readonly name: string;
  readonly source: "saved" | "history";
  transactionCount: number;
  lastUsed: string | null;
}

export const searchMerchants = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* searchArguments(args);
  const query = input.query ?? "";
  if (normalize(query) === "") {
    return yield* fail("query: required");
  }
  const page = yield* paging(input.limit, input.cursor);
  // countryCode narrows public brands only. There is no brand base here, and the user's own
  // merchants carry no country.
  const saved = new Map<string, MerchantHit>();
  const names = new Set<string>();
  for (const merchant of (yield* call.merchants).values()) {
    saved.set(merchant.id, {
      merchantId: merchant.id,
      name: merchant.title,
      source: "saved",
      transactionCount: 0,
      lastUsed: null,
    });
    names.add(normalize(merchant.title));
  }
  // Payees that were typed and never saved as a merchant.
  const history = new Map<string, MerchantHit>();
  for (const transaction of yield* call.all(kinds.transaction)) {
    if (transaction.deleted) {
      continue;
    }
    let hit = saved.get(transaction.merchant ?? "");
    const payee = normalize(transaction.payee ?? "");
    if (hit === undefined && payee !== "" && !names.has(payee)) {
      hit = history.get(payee) ?? {
        merchantId: null,
        name: (transaction.payee ?? "").trim(),
        source: "history",
        transactionCount: 0,
        lastUsed: null,
      };
      history.set(payee, hit);
    }
    if (hit === undefined) {
      continue;
    }
    hit.transactionCount++;
    if (hit.lastUsed === null || transaction.date > hit.lastUsed) {
      hit.lastUsed = transaction.date;
    }
  }
  const hits = [...saved.values(), ...history.values()]
    .flatMap((hit) => {
      const place = rank(query, hit.name);
      return place < ranks.length ? { hit, rank: place } : [];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        compare(b.hit.source, a.hit.source) ||
        b.hit.transactionCount - a.hit.transactionCount ||
        compare(normalize(a.hit.name), normalize(b.hit.name)),
    )
    .map(({ hit, rank }) => ({
      merchantId: hit.merchantId,
      name: hit.name,
      source: hit.source,
      match: ranks[rank],
      transactionCount: hit.transactionCount,
      lastUsed: hit.lastUsed,
    }));
  const { rows, nextCursor } = pageOf(hits, page);
  return { data: rows, references: {}, nextCursor };
});

// ---- search_financial_institutions ----

export const searchFinancialInstitutions = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const input = yield* searchArguments(args);
  const wanted = words(normalize(input.query ?? ""));
  if (wanted.length === 0) {
    return yield* fail("query: required");
  }
  const page = yield* paging(input.limit, input.cursor);
  const country = input.countryCode?.toUpperCase();
  const used = new Set([...(yield* call.accounts).values()].map((account) => account.company));
  const hits = (yield* call.companies)
    .filter(
      (company) =>
        company.deleted === false &&
        (country === undefined || (company.countryCode ?? "").toUpperCase() === country),
    )
    .map((company) => {
      const text = normalize(`${company.title} ${company.fullTitle ?? ""}`);
      return {
        found: wanted.filter((word) => text.includes(word)).length,
        out: {
          id: company.id,
          name: company.title,
          fullName: company.fullTitle ?? null,
          countryCode: company.countryCode ?? null,
          website: company.www ?? null,
          isUsed: used.has(company.id),
        },
      };
    })
    .filter(({ found }) => found > 0)
    .sort(
      (a, b) =>
        Number(b.out.isUsed) - Number(a.out.isUsed) ||
        b.found - a.found ||
        compare(normalize(a.out.name), normalize(b.out.name)) ||
        a.out.id - b.out.id,
    )
    .map(({ out }) => out);
  const { rows, nextCursor } = pageOf(hits, page);
  return { data: rows, references: {}, nextCursor };
});
