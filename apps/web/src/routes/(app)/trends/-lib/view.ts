// What the Trends page can show, as its search params spell it. Apart from the page and its
// helpers, so validating the URL does not load them before the page is opened.

/** The page's parts: the period's sums, each account's balance, and what lies ahead. */
export const TREND_TABS = ["summary", "accounts", "ahead"] as const;
export type TrendTab = (typeof TREND_TABS)[number];

/** The spans Trends once offered as `range`, still read from old links and mapped to presets. */
export const TREND_RANGES = ["1Y", "3Y", "All"] as const;
export type TrendRange = (typeof TREND_RANGES)[number];

/** How far ahead the forecast looks, and how many months that is. */
export const FORECAST_AHEAD = { "6m": 6, "1y": 12, "2y": 24, "5y": 60 } as const;
export type ForecastAhead = keyof typeof FORECAST_AHEAD;
export const FORECAST_AHEADS = Object.keys(FORECAST_AHEAD) as ForecastAhead[];
export const FORECAST_DEFAULT: ForecastAhead = "1y";
