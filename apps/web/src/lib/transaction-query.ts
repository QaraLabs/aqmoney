import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { categoryOf, isRefund, movementOf, shownAmount, topCategoryOf } from "./ledger.ts";
import { parseAmount, toDecimalString, toUnits } from "./money.ts";
import { m } from "#/shared/i18n/messages.js";

// The transaction search, written the way GitHub's issue search is (DESIGN.md, Transaction search):
// free words, and `key:value` qualifiers that narrow by one field. The whole query is one string,
// the `q` search param, so a filtered list is a link like any other.
//
//   kaspi coffee                      every word in the payee, comment, category, account or amount
//   category:"Eating out"             the category, or every subcategory of it
//   category:none                     an expense or income with no category
//   account:Kaspi payee:Magnum        the account on either leg; the payee or merchant
//   type:expense                      expense, income, transfer (savings moves too) or debt
//   amount:>5000  amount:100..500     the row's amount in its own currency
//   date:2026-01  date:>=2026-01-15   a day, a month, or a range of days
//   is:refund                         income in an expense category, a returned purchase
//   has:receipt                       a fiscal receipt is attached
//   -category:Taxi                    a leading minus excludes
//
// Qualifiers of one key are alternatives (`type:income type:expense`); different keys, the words,
// and every excluded qualifier must all hold. A key this search does not know reads as a word.

export const FILTER_KEYS = [
  "account",
  "category",
  "payee",
  "type",
  "amount",
  "date",
  "is",
  "has",
] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export const TYPE_VALUES = ["expense", "income", "transfer", "debt"] as const;
export type TypeValue = (typeof TYPE_VALUES)[number];

/** What a row is (`is:`), and what it carries (`has:`). */
export const IS_VALUES = ["refund"] as const;
export type IsValue = (typeof IS_VALUES)[number];
export const HAS_VALUES = ["receipt"] as const;
export type HasValue = (typeof HAS_VALUES)[number];

/** The keys whose values are a fixed list, offered as they are spelled. */
const FIXED_VALUES = { type: TYPE_VALUES, is: IS_VALUES, has: HAS_VALUES } as const;

export interface FilterTerm {
  readonly key: FilterKey;
  readonly value: string;
  readonly negated: boolean;
}

export interface ParsedQuery {
  readonly terms: readonly FilterTerm[];
  /** The free words, in the order typed. */
  readonly words: readonly string[];
}

/** One whitespace-separated piece of the query; spaces inside quotes do not split it. */
export interface QueryToken {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface Lookups {
  readonly tagsById: ReadonlyMap<string, Tag>;
  readonly accountsById: ReadonlyMap<string, Account>;
  readonly merchantsById: ReadonlyMap<string, Merchant>;
}

const fold = (text: string) => text.toLocaleLowerCase().replaceAll("ё", "е");
const isKey = (key: string): key is FilterKey => (FILTER_KEYS as readonly string[]).includes(key);

export function tokenize(query: string): QueryToken[] {
  const tokens: QueryToken[] = [];
  let start = -1;
  let quoted = false;
  for (let i = 0; i <= query.length; i++) {
    const char = query[i];
    const space = char === undefined || (!quoted && /\s/.test(char));
    if (space) {
      if (start !== -1) tokens.push({ start, end: i, text: query.slice(start, i) });
      start = -1;
      continue;
    }
    if (start === -1) start = i;
    if (char === '"') quoted = !quoted;
  }
  return tokens;
}

/** A token as a qualifier: its key, its value without quotes, and whether it excludes. */
export function qualifierOf(text: string): FilterTerm | null {
  const match = /^(-?)([a-z]+):(.*)$/i.exec(text);
  if (!match) return null;
  const key = (match[2] ?? "").toLowerCase();
  if (!isKey(key)) return null;
  return { key, value: (match[3] ?? "").replaceAll('"', ""), negated: match[1] === "-" };
}

export function parseQuery(query: string): ParsedQuery {
  const terms: FilterTerm[] = [];
  const words: string[] = [];
  for (const token of tokenize(query)) {
    const term = qualifierOf(token.text);
    // a qualifier still being typed (`account:`) narrows nothing yet
    if (term && term.value !== "") terms.push(term);
    else if (!term) words.push(token.text.replaceAll('"', ""));
  }
  return { terms, words };
}

/** A value as the query writes it: in quotes when it has a space. */
export function quoteValue(value: string): string {
  const clean = value.replaceAll('"', "");
  return /\s/.test(clean) ? `"${clean}"` : clean;
}

// ---- the filter panel ----
// The panel (Transactions' Filters) edits the same query the field does: it reads what a key
// includes, and writes a key's values back in place of the ones it had. Everything else, words and
// excluded qualifiers included, stays as typed, so the two never disagree.

/** The values the query includes for a key, as written: its qualifiers without a minus. */
export function includedValues(query: string, key: FilterKey): string[] {
  return parseQuery(query)
    .terms.filter((term) => term.key === key && !term.negated)
    .map((term) => term.value);
}

/**
 * The query with a key's included qualifiers replaced by `values`, written where the first of them
 * was (at the end when there was none), so a pick never moves what is around it.
 */
export function withIncluded(query: string, key: FilterKey, values: readonly string[]): string {
  const kept: string[] = [];
  let at = -1;
  for (const token of tokenize(query)) {
    const term = qualifierOf(token.text);
    if (term?.key === key && !term.negated) {
      if (at === -1) at = kept.length;
    } else kept.push(token.text);
  }
  const written = values.map((value) => `${key}:${quoteValue(value)}`);
  kept.splice(at === -1 ? kept.length : at, 0, ...written);
  return kept.join(" ");
}

/** Whether two values name the same thing, as the search compares them. */
export const sameValue = (a: string, b: string): boolean => fold(a) === fold(b);

/**
 * The searches a transaction offers to narrow the list to its kind: its payee, its category, and each of its
 * accounts, in that order. The row's menu and the editor's menu both list these.
 */
export function filtersOf(
  t: Transaction,
  lookups: Lookups,
): { readonly key: "payee" | "category" | "account"; readonly value: string }[] {
  const merchant = t.merchant === null ? undefined : lookups.merchantsById.get(t.merchant);
  const payee = merchant?.title ?? t.payee;
  const category = categoryOf(t, lookups.tagsById);
  const accounts = new Set(
    [t.outcomeAccount, t.incomeAccount].flatMap(
      (id) => lookups.accountsById.get(id ?? "")?.title ?? [],
    ),
  );
  return [
    ...(payee ? [{ key: "payee" as const, value: payee }] : []),
    ...(category ? [{ key: "category" as const, value: category.title }] : []),
    ...[...accounts].map((value) => ({ key: "account" as const, value })),
  ];
}

export type TransactionFilter = ReturnType<typeof filtersOf>[number];

/** A filter as a menu names it. */
export function filterLabel({ key, value }: TransactionFilter): string {
  if (key === "payee") return m.tx_menu_payee({ payee: value });
  if (key === "category") return m.tx_menu_category({ category: value });
  return m.tx_menu_account({ account: value });
}

/** Whether a transaction matches the whole query. */
export function matchesQuery(t: Transaction, query: ParsedQuery, lookups: Lookups): boolean {
  const byKey = new Map<FilterKey, FilterTerm[]>();
  for (const term of query.terms) {
    if (term.negated) {
      if (matchesTerm(t, term, lookups)) return false;
    } else byKey.set(term.key, [...(byKey.get(term.key) ?? []), term]);
  }
  for (const terms of byKey.values()) {
    if (!terms.some((term) => matchesTerm(t, term, lookups))) return false;
  }
  return matchesWords(t, query.words, lookups);
}

function matchesTerm(t: Transaction, term: FilterTerm, lookups: Lookups): boolean {
  const value = fold(term.value);
  switch (term.key) {
    case "account":
      return [t.incomeAccount, t.outcomeAccount].some(
        (id) => fold(lookups.accountsById.get(id ?? "")?.title ?? "") === value,
      );
    case "category": {
      if (value === UNCATEGORISED_VALUE) return isUncategorised(t, lookups);
      const category = categoryOf(t, lookups.tagsById);
      if (!category) return false;
      const top = topCategoryOf(category, lookups.tagsById);
      return fold(category.title) === value || fold(top.title) === value;
    }
    case "payee": {
      const merchant = t.merchant === null ? undefined : lookups.merchantsById.get(t.merchant);
      return fold(merchant?.title ?? "") === value || fold(t.payee ?? "") === value;
    }
    case "type":
      return typeOf(t, lookups.accountsById) === value;
    case "amount":
      return compare(
        shownAmount(t, movementOf(t, lookups.accountsById)).units,
        term.value,
        parseAmount,
      );
    case "date":
      return compare(t.date, term.value, (v) => (/^\d{4}(-\d{2}(-\d{2})?)?$/.test(v) ? v : null));
    case "is":
      return value === "refund" && isRefund(t, lookups.accountsById, lookups.tagsById);
    case "has":
      return value === "receipt" && Boolean(t.qrCode);
  }
}

// `category:none`: the word stays English like the keys, and a category of that name is not
// reachable by `category:` (its words still find it)
const UNCATEGORISED_VALUE = "none";
export const UNCATEGORISED_TERM = `category:${UNCATEGORISED_VALUE}`;

/**
 * An expense or income that has no category, or one since deleted. Transfers (savings moves too)
 * and debts never take a category, so they are never uncategorised.
 */
export function isUncategorised(
  t: Transaction,
  lookups: Pick<Lookups, "tagsById" | "accountsById">,
): boolean {
  const type = typeOf(t, lookups.accountsById);
  return (type === "expense" || type === "income") && !categoryOf(t, lookups.tagsById);
}

/** Whether the query narrows to uncategorised rows, as the Transactions chip shows it. */
export const narrowsToUncategorised = (query: ParsedQuery) =>
  query.terms.some(
    (term) => term.key === "category" && !term.negated && fold(term.value) === UNCATEGORISED_VALUE,
  );

/** The query with `category:none` added, or taken out wherever it is (the chip's toggle). */
export function toggleUncategorised(query: string, on: boolean): string {
  if (on) return `${query.trim()} ${UNCATEGORISED_TERM}`.trim();
  return tokenize(query)
    .filter((token) => {
      const term = qualifierOf(token.text);
      return !(term && narrowsToUncategorised({ terms: [term], words: [] }));
    })
    .map((token) => token.text)
    .join(" ");
}

/** The type a row is filtered by: a move into or out of savings is a transfer. */
export function typeOf(t: Transaction, accountsById: ReadonlyMap<string, Account>): TypeValue {
  const movement = movementOf(t, accountsById);
  return movement === "to-savings" || movement === "from-savings" ? "transfer" : movement;
}

/**
 * `>x`, `>=x`, `<x`, `<=x`, `a..b` (both included, either end open) or `x`. A date that names a
 * month or a year (`2026-01`) is equal to every day in it and compares by its first or last day.
 */
function compare<T extends number | string>(
  actual: T,
  expression: string,
  parse: (text: string) => T | null,
): boolean {
  const inside = (low: T | null, high: T | null) =>
    (low === null || !below(actual, low)) && (high === null || !above(actual, high));
  const range = /^(.*)\.\.(.*)$/.exec(expression);
  if (range) {
    const low = range[1] ? parse(range[1]) : null;
    const high = range[2] ? parse(range[2]) : null;
    if ((range[1] && low === null) || (range[2] && high === null)) return false;
    return inside(low, high);
  }
  const match = /^(>=|<=|>|<)?(.+)$/.exec(expression);
  const operand = match?.[2] === undefined ? null : parse(match[2]);
  if (operand === null) return false;
  switch (match?.[1]) {
    case ">":
      return above(actual, operand);
    case ">=":
      return !below(actual, operand);
    case "<":
      return below(actual, operand);
    case "<=":
      return !above(actual, operand);
    default:
      return inside(operand, operand);
  }
}

// a date compares with a shorter date (a month, a year) by its prefix: a day in January is neither
// below nor above "2026-01"
function below<T extends number | string>(actual: T, bound: T): boolean {
  if (typeof actual === "string" && typeof bound === "string")
    return actual.slice(0, bound.length) < bound;
  return actual < bound;
}

function above<T extends number | string>(actual: T, bound: T): boolean {
  if (typeof actual === "string" && typeof bound === "string")
    return actual.slice(0, bound.length) > bound;
  return actual > bound;
}

/**
 * Every word must appear in the payee, the comment, the category (or its parent) or an account
 * name, or, when it is a number, be the start of either amount ("31240", "31 240", "31240,5"), so
 * words and an amount combine: "taxi 1500".
 */
function matchesWords(t: Transaction, words: readonly string[], lookups: Lookups): boolean {
  if (words.length === 0) return true;
  const category = categoryOf(t, lookups.tagsById);
  const merchant = t.merchant === null ? undefined : lookups.merchantsById.get(t.merchant);
  const text = fold(
    [
      t.payee,
      t.comment,
      merchant?.title,
      category?.title,
      category ? topCategoryOf(category, lookups.tagsById).title : undefined,
      lookups.accountsById.get(t.incomeAccount ?? "")?.title,
      lookups.accountsById.get(t.outcomeAccount ?? "")?.title,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  const amounts = [t.income, t.outcome]
    .filter((amount) => amount > 0)
    .map((amount) => toDecimalString(toUnits(amount)));
  return joinGroupedNumbers(words).every((word) => {
    if (text.includes(fold(word))) return true;
    const digits = word.replace(",", ".");
    return NUMBER.test(digits) && amounts.some((a) => a.startsWith(digits));
  });
}

const NUMBER = /^\d+(\.\d*)?$/;
const THOUSANDS = /^\d{3}([.,]\d*)?$/;

// a number typed with grouping spaces is one word to the reader: "31 240" is 31240, and a group of
// three digits after a number belongs to it
function joinGroupedNumbers(words: readonly string[]): string[] {
  const out: string[] = [];
  for (const word of words) {
    const last = out.at(-1);
    if (last !== undefined && /^\d+$/.test(last) && THOUSANDS.test(word))
      out[out.length - 1] = last + word;
    else out.push(word);
  }
  return out;
}

// ---- suggestions ----

/** The token the caret is in or touches, else an empty one at the caret. */
export function tokenAt(query: string, caret: number): QueryToken {
  return (
    tokenize(query).find((token) => token.start <= caret && caret <= token.end) ?? {
      start: caret,
      end: caret,
      text: "",
    }
  );
}

export type Suggestion =
  | { readonly kind: "key"; readonly key: FilterKey }
  | { readonly kind: "value"; readonly key: FilterKey; readonly value: string };

export interface Candidates {
  readonly account: readonly string[];
  readonly category: readonly string[];
  readonly payee: readonly string[];
}

const MAX_VALUES = 50;

/**
 * What to offer for the token being typed: the keys it could start (all of them in an empty
 * token), or, after `key:`, the values that contain what follows. Amounts and dates are typed.
 */
export function suggest(token: QueryToken, candidates: Candidates): Suggestion[] {
  const text = token.text.replace(/^-/, "");
  const term = qualifierOf(token.text);
  if (!term) {
    if (text.includes(":") || text.includes('"')) return [];
    const typed = text.toLowerCase();
    return FILTER_KEYS.filter((key) => key.startsWith(typed) && key !== typed).map((key) => ({
      kind: "key",
      key,
    }));
  }
  if (term.key === "amount" || term.key === "date") return [];
  const values: readonly string[] =
    term.key === "type" || term.key === "is" || term.key === "has"
      ? FIXED_VALUES[term.key]
      : candidates[term.key];
  const typed = fold(term.value);
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const value of values) {
    const folded = fold(value);
    if (seen.has(folded) || !folded.includes(typed) || folded === typed) continue;
    seen.add(folded);
    out.push({ kind: "value", key: term.key, value });
    if (out.length === MAX_VALUES) break;
  }
  return out;
}

/** The query with a suggestion in place of the token, and where the caret goes after it. */
export function applySuggestion(
  query: string,
  token: QueryToken,
  suggestion: Suggestion,
): { readonly query: string; readonly caret: number } {
  const sign = token.text.startsWith("-") ? "-" : "";
  const before = query.slice(0, token.start);
  const after = query.slice(token.end).replace(/^\s*/, "");
  const inserted =
    suggestion.kind === "key"
      ? `${sign}${suggestion.key}:`
      : `${sign}${suggestion.key}:${quoteValue(suggestion.value)} `;
  return {
    query: `${before}${inserted}${after}`,
    caret: before.length + inserted.length,
  };
}
