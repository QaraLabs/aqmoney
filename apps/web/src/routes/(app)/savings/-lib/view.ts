import type { PeriodPreset } from "#/lib/period.ts";

// What the Savings page can show, as its search params spell it. Apart from the page and its
// helpers, so validating the URL does not load them before the page is opened.

/** The presets the period picker offers here (DESIGN.md, Period picker); the year to date when none is set. */
export const SAVINGS_PRESETS: readonly PeriodPreset[] = [
  "1m",
  "3m",
  "ytd",
  "1y",
  "last-year",
  "all",
];
export const SAVINGS_DEFAULT_PERIOD = "ytd" satisfies PeriodPreset;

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
