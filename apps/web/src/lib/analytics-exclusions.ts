import { categoryOf } from "#/lib/ledger.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

export interface AnalyticsExclusions {
  readonly accounts: readonly string[];
  readonly categories: readonly string[];
}

export const exclusionCount = (exclusions: AnalyticsExclusions): number =>
  exclusions.accounts.length + exclusions.categories.length;

/**
 * Filters out transactions touching any excluded account or carrying any excluded category
 * (or subcategory of an excluded parent category).
 */
export function filterAnalyticsTransactions(
  transactions: readonly Transaction[],
  exclusions: AnalyticsExclusions,
  tagsById: ReadonlyMap<string, Tag>,
): Transaction[] {
  if (exclusions.accounts.length === 0 && exclusions.categories.length === 0) {
    return [...transactions];
  }
  const excludedAccounts = new Set(exclusions.accounts);
  const excludedCategories = new Set(exclusions.categories);
  return transactions.filter((t) => {
    if (excludedAccounts.size > 0) {
      if (t.incomeAccount !== null && excludedAccounts.has(t.incomeAccount)) return false;
      if (t.outcomeAccount !== null && excludedAccounts.has(t.outcomeAccount)) return false;
    }
    if (excludedCategories.size > 0) {
      const cat = categoryOf(t, tagsById);
      if (cat && (excludedCategories.has(cat.id) || excludedCategories.has(cat.parent ?? ""))) {
        return false;
      }
    }
    return true;
  });
}
