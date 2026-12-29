// The order the reader gave the screens and each page's blocks. A saved order may be older than the
// app: ids it does not know are dropped, and ones it lacks follow in the default order.

export const SCREENS = [
  "overview",
  "transactions",
  "schedule",
  "budget",
  "analytics",
  "networth",
  "projections",
] as const;
export type Screen = (typeof SCREENS)[number];

/** A phone's bottom bar holds three screens beside Accounts, the rest are under More: these until the reader reorders. */
const DEFAULT_PHONE_BAR: ReadonlyArray<Screen> = ["overview", "transactions", "networth"];

export function phoneBar(
  saved: ReadonlyArray<string>,
  labs: ReadonlyArray<string>,
): ReadonlyArray<Screen> {
  return saved.length === 0 ? DEFAULT_PHONE_BAR : shownScreens(saved, labs).slice(0, 3);
}

/** Experimental screens, which appear once the reader turns them on in Settings, Labs. */
export const LABS = ["projections"] as const satisfies ReadonlyArray<Screen>;
export type Lab = (typeof LABS)[number];

/** The screens in the reader's order, without the experimental ones that are off. */
export function shownScreens(
  saved: ReadonlyArray<string>,
  labs: ReadonlyArray<string>,
): Array<Screen> {
  return arrange(saved, SCREENS).filter((id) => labs.includes(id) || !LABS.some((l) => l === id));
}

export const PAGE_BLOCKS = {
  overview: ["figures", "spending", "daily", "transactions", "coming"],
  budget: ["safe", "expenses", "income"],
  analytics: ["summary", "chart", "changes", "largest"],
  // the savings block keeps the id readers' arrangements were saved with
  networth: ["networth", "growth", "flow", "loans", "balances"],
  projections: ["projection", "plans", "runway"],
} as const;
export type BlockPage = keyof typeof PAGE_BLOCKS;

export type BlockId<P extends BlockPage> = (typeof PAGE_BLOCKS)[P][number];

export function arrange<T extends string>(
  saved: ReadonlyArray<string>,
  all: ReadonlyArray<T>,
): Array<T> {
  const known = [...new Set(saved)].flatMap((id) => all.filter((item) => item === id));
  return [...known, ...all.filter((item) => !known.includes(item))];
}

/** The list with `id` moved one step up (-1) or down (1); unchanged at either end. */
export function moved<T>(list: ReadonlyArray<T>, id: T, by: -1 | 1): Array<T> {
  const from = list.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= list.length) {
    return [...list];
  }
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
