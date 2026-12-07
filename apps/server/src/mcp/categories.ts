// Categories, merchants, institutions and help: list_categories, upsert_categories,
// create_merchant, search_merchants, search_financial_institutions and search_help.
import { randomUUID } from "node:crypto";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as Entities from "../sync/entities.ts";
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
import { type Call, kinds } from "./Ledger.ts";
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
  budgetExpense: tag.budgetOutcome,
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
    if (title === "") return yield* fail(`${path}.name: must not be empty`);
    const parent = item.parentId === undefined ? base.parent : item.parentId;
    if (parent === id) return yield* fail(`${path}.parentId: a category cannot be its own parent`);
    const showIncome = item.isIncome === undefined ? base.showIncome : (item.isIncome ?? false);
    const showOutcome = item.isExpense === undefined ? base.showOutcome : (item.isExpense ?? false);
    const tag: Entities.Tag = {
      ...base,
      title,
      parent,
      showIncome,
      showOutcome,
      archive: item.isArchived === undefined ? base.archive : (item.isArchived ?? false),
      // ZenMoney's budget flags for a new category are not known; ours follow the shown sides.
      budgetIncome: stored === undefined ? showIncome : base.budgetIncome,
      budgetOutcome: stored === undefined ? showOutcome : base.budgetOutcome,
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
    if (tag.parent === null) continue;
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

// ---- create_merchant ----

const merchantArguments = decode(Schema.Struct({ name: absent(Text) }));

export const createMerchant = Effect.fnUntraced(function* (call: Call, args: unknown) {
  const name = words((yield* merchantArguments(args)).name ?? "").join(" ");
  if (name === "") return yield* fail("name: must not be empty");
  const existing = yield* merchantByName(call, name);
  if (existing !== undefined) {
    return { status: "already_exists", merchant: { id: existing.id, name: existing.title } };
  }
  const id = randomUUID();
  yield* call.push({
    merchant: [{ ...Entities.newMerchant, id, user: call.space, title: name, changed: call.now }],
  });
  return { status: "created", merchant: { id, name } };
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
  if (normalize(query) === "") return yield* fail("query: required");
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
    if (transaction.deleted) continue;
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
    if (hit === undefined) continue;
    hit.transactionCount++;
    if (hit.lastUsed === null || transaction.date > hit.lastUsed) hit.lastUsed = transaction.date;
  }
  const hits = [...saved.values(), ...history.values()]
    .map((hit) => ({ hit, rank: rank(query, hit.name) }))
    .filter(({ rank }) => rank < ranks.length)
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
  if (wanted.length === 0) return yield* fail("query: required");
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

// ---- search_help ----

const helpArguments = decode(
  Schema.Struct({ query: absent(Text), limit: absent(Schema.Int), topic: absent(Text) }),
);

export const searchHelp = Effect.fnUntraced(function* (_call: Call, args: unknown) {
  const input = yield* helpArguments(args);
  const limit = input.limit ?? 1;
  if (limit < 1 || limit > 20) return yield* fail("limit: 1-20");
  if ((input.topic ?? "refunds") !== "refunds") return yield* fail("topic: refunds");
  return {
    data: [],
    nextCursor: null,
    note: "This server has no support articles yet. Answer from the tool descriptions or say that help is unavailable.",
  };
});
