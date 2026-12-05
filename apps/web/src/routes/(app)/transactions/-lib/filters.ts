import {
  includedValues,
  sameValue,
  withIncluded,
  type FilterKey,
} from "#/lib/transaction-query.ts";

// What the filter panel reads from the search and writes to it. The query stays the one source:
// these only look at its qualifiers and rewrite them (`withIncluded`).

/** The keys the panel sets; the others (amount, date, excluded values) stay typed. */
const PANEL_KEYS = [
  "type",
  "account",
  "category",
  "payee",
  "is",
  "has",
] as const satisfies readonly FilterKey[];

/** How many of the panel's filters the query sets: a key counts once, however many values. */
export const activeFilters = (query: string): number =>
  PANEL_KEYS.filter((key) => includedValues(query, key).length > 0).length;

/**
 * The values the query includes for a key, spelled as `options` spells them where one matches
 * ("account:kaspi" is the account "Kaspi"), each once.
 */
export function listFilter(query: string, key: FilterKey, options: readonly string[]): string[] {
  const values = includedValues(query, key).map(
    (value) => options.find((option) => sameValue(option, value)) ?? value,
  );
  return values.filter((value, index) => values.findIndex((v) => sameValue(v, value)) === index);
}

/** Whether the query includes one value of a key: `is:refund`. */
export const flagOn = (query: string, key: FilterKey, value: string): boolean =>
  includedValues(query, key).some((v) => sameValue(v, value));

/** The query with one value of a key included or left out, the key's other values kept. */
export const setFlag = (query: string, key: FilterKey, value: string, on: boolean): string =>
  withIncluded(query, key, [
    ...includedValues(query, key).filter((v) => !sameValue(v, value)),
    ...(on ? [value] : []),
  ]);

/** The query without anything the panel sets; words and typed qualifiers stay. */
export const withoutPanelFilters = (query: string): string =>
  PANEL_KEYS.reduce((rest, key) => withIncluded(rest, key, []), query);
