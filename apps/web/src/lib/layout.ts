// The order the reader gave the screens and each page's blocks. A saved order may be older than the
// app: ids it does not know are dropped, and ones it lacks follow in the default order.

export const SCREENS = [
  "overview",
  "transactions",
  "plan",
  "savings",
  "analytics",
  "trends",
] as const;
export type Screen = (typeof SCREENS)[number];

/** The sidebar's second group in the default order. */
export const LOOK_BACK: readonly Screen[] = ["analytics", "trends"];

/** A phone's bottom bar holds three screens beside Accounts, the rest are under More: these until the reader reorders. */
const DEFAULT_PHONE_BAR: readonly Screen[] = ["overview", "transactions", "savings"];

export function phoneBar(saved: readonly string[]): readonly Screen[] {
  return saved.length === 0 ? DEFAULT_PHONE_BAR : arrange(saved, SCREENS).slice(0, 3);
}

export const PAGE_BLOCKS = {
  overview: ["figures", "spending", "daily", "transactions", "coming"],
  plan: ["safe", "budget", "trajectory"],
  analytics: ["summary", "chart", "changes", "largest"],
  savings: ["growth", "accounts", "changes", "movements"],
  trends: ["networth", "cashflow", "forecast", "balances", "loans"],
} as const;
export type BlockPage = keyof typeof PAGE_BLOCKS;

/** Blocks a page has but shows only once the reader turns them on. */
export const DEFAULT_HIDDEN: { readonly [P in BlockPage]?: readonly BlockId<P>[] } = {
  overview: ["daily"],
};
export type BlockId<P extends BlockPage> = (typeof PAGE_BLOCKS)[P][number];

export function arrange<T extends string>(saved: readonly string[], all: readonly T[]): T[] {
  const known = [...new Set(saved)].flatMap((id) => all.filter((item) => item === id));
  return [...known, ...all.filter((item) => !known.includes(item))];
}

/** The list with `id` moved one step up (-1) or down (1); unchanged at either end. */
export function moved<T>(list: readonly T[], id: T, by: -1 | 1): T[] {
  const from = list.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
