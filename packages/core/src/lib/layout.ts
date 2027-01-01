// The order the reader gave the screens and each page's blocks. A saved order may be older than the
// app: ids it does not know are dropped, and ones it lacks follow in the default order.

/** Experimental screens, which appear once the reader turns them on in Settings, Labs. */
export const LAB_SCREENS = ["projections", "subscriptions", "events"] as const;

/** All that Labs offers: the phone's glass look on a wide screen too, and the screens. */
export const LABS = ["glass", ...LAB_SCREENS] as const;
export type Lab = (typeof LABS)[number];

export const SCREENS = [
  "overview",
  "transactions",
  "schedule",
  "budget",
  "analytics",
  "networth",
  ...LAB_SCREENS,
] as const;
export type Screen = (typeof SCREENS)[number];

/** The screens in the reader's order, without the experimental ones that are off. */
export function shownScreens(
  saved: ReadonlyArray<string>,
  labs: ReadonlyArray<string>,
): Array<Screen> {
  return arrange(saved, SCREENS).filter(
    (id) => labs.includes(id) || !LAB_SCREENS.some((lab) => lab === id),
  );
}

export const PAGE_BLOCKS = {
  overview: ["figures", "spending", "daily", "transactions", "coming"],
  budget: ["safe", "expenses", "income"],
  analytics: ["summary", "chart", "changes", "largest"],
  // the savings block keeps the id readers' arrangements were saved with
  networth: ["networth", "growth", "flow", "loans", "balances"],
  projections: ["projection", "loans", "plans", "runway"],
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

/** The screens a reader can pick as their home page (Settings), the app's first screen. */
export const HOME_PAGES = ["/overview", "/transactions"] as const;
export type HomePage = (typeof HOME_PAGES)[number];

/** The open sidebar's width in px: as it comes, and how far it can be dragged. */
export const SIDEBAR_WIDTH = { initial: 272, min: 220, max: 480 };
