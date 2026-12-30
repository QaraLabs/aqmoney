import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { categoryOf, topCategoryOf } from "./ledger.ts";
import { toDecimalString, toUnits } from "./money.ts";

// The transaction search (DESIGN.md, Transaction search): free text, the `q` search param. Every
// word must appear in the payee, the comment, the category (or its parent) or an account name, or,
// when it is a number, be the start of either amount, so words and an amount combine: "taxi 1500".
// Narrowing by a field (type, account, category, payee) is a filter with its own search param
// (`transaction-filters.ts`), not something typed here.

export interface Lookups {
  readonly tagsById: ReadonlyMap<string, Tag>;
  readonly accountsById: ReadonlyMap<string, Account>;
  readonly merchantsById: ReadonlyMap<string, Merchant>;
}

/** Text as the search compares it: case and ё aside. */
export const fold = (text: string) => text.toLocaleLowerCase().replaceAll("ё", "е");

/** Whether a transaction matches the search text; an empty search lets everything through. */
export function matchesSearch(t: Transaction, query: string, lookups: Lookups): boolean {
  const words = query.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return true;
  }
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
  const amounts = [t.income, t.outcome].flatMap((amount) =>
    amount > 0 ? [toDecimalString(toUnits(amount))] : [],
  );
  return joinGroupedNumbers(words).every((word) => {
    if (text.includes(fold(word))) {
      return true;
    }
    const digits = word.replace(",", ".");
    return NUMBER.test(digits) && amounts.some((a) => a.startsWith(digits));
  });
}

const NUMBER = /^\d+(\.\d*)?$/;
const THOUSANDS = /^\d{3}([.,]\d*)?$/;

// a number typed with grouping spaces is one word to the reader: "31 240" is 31240, and a group of
// three digits after a number belongs to it
function joinGroupedNumbers(words: ReadonlyArray<string>): Array<string> {
  const out: Array<string> = [];
  for (const word of words) {
    const last = out.at(-1);
    if (last !== undefined && /^\d+$/.test(last) && THOUSANDS.test(word)) {
      out[out.length - 1] = last + word;
    } else {
      out.push(word);
    }
  }
  return out;
}
