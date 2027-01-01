import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

const INTEREST_TITLE = /interest|процент|%/i;

/**
 * Categories whose title says interest ('Interest', 'Проценты', 'Проценты по вкладу', '% on deposit') and their
 * subcategories. ZenMoney has no interest flag on a category, so the title is the only hint; the UI may let the user
 * pick others.
 */
export function interestTagIds(tags: Iterable<Tag>): Set<string> {
  const list = [...tags];
  const top = new Set(list.flatMap((t) => (INTEREST_TITLE.test(t.title) ? [t.id] : [])));
  return new Set(
    list.flatMap((t) => (top.has(t.id) || (t.parent !== null && top.has(t.parent)) ? [t.id] : [])),
  );
}

/**
 * Interest: income on one savings account that is a deposit with a positive rate (anything a deposit earns is its
 * interest), or whose category is one of `interestTags`. Any other income there is "other income".
 */
export function isInterest(
  t: Pick<Transaction, "tag">,
  account: Account | undefined,
  interestTags: ReadonlySet<string>,
): boolean {
  if (account?.type === "deposit" && (account.percent ?? 0) > 0) {
    return true;
  }
  const category = t.tag?.[0];
  return category !== undefined && interestTags.has(category);
}
