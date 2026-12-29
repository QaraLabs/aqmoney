import { foldPayee, payeeMatch } from "#/lib/merchant-usage.ts";
import type { MerchantUsage } from "#/lib/merchant-usage.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";

// The payees screen lists ZenMoney's payee records (merchants). A transaction with only a typed
// payee and no record is not one of them: it has nothing to rename, merge or delete.

export interface PayeeEntry {
  readonly merchant: Merchant;
  /** Live transactions linked to it. */
  readonly count: number;
  /** The website its logo comes from. */
  readonly domain: string | null;
}

/**
 * The payees whose name, or the bank's wording of them, holds every word of `query`, by name, so
 * duplicates ("Green Market", "GREEN MARKET") sit next to each other.
 */
export function payeeEntries(
  merchants: ReadonlyArray<Merchant>,
  usage: ReadonlyMap<string, MerchantUsage>,
  query: string,
  locale: string,
): Array<PayeeEntry> {
  const words = foldPayee(query).split(" ").filter(Boolean);
  return merchants
    .filter((merchant) => payeeMatch(merchant.title, usage.get(merchant.id), words) !== null)
    .sort(
      (a, b) =>
        a.title.localeCompare(b.title, locale, { sensitivity: "base" }) ||
        a.title.localeCompare(b.title, locale),
    )
    .map((merchant) => {
      const used = usage.get(merchant.id);
      return { merchant, count: used?.count ?? 0, domain: used?.domain ?? null };
    });
}
