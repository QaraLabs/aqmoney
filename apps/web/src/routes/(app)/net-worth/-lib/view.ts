// What the Net worth page can show, as its search params spell it. Apart from the page and its
// helpers, so validating the URL does not load them before the page is opened.

/** How the growth chart's area is split: one total, or stacked by account or by currency. */
export const GROWTH_VIEWS = ["total", "account", "currency"] as const;
export type GrowthView = (typeof GROWTH_VIEWS)[number];

/** The waterfall's bars between opening and closing, in this order. */
export const WATERFALL_KINDS = [
  "contributions",
  "withdrawals",
  "interest",
  "expenses",
  "other-income",
  "archived",
  "exchange-rate",
] as const;
export type WaterfallKind = (typeof WATERFALL_KINDS)[number];
