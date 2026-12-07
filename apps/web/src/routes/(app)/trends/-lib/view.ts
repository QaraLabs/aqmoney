// What the Trends page can show, as its search params spell it. Apart from the page and its
// helpers, so validating the URL does not load them before the page is opened.

/** The spans Trends once offered as `range`, still read from old links and mapped to presets. */
export const TREND_RANGES = ["1Y", "3Y", "All"] as const;
export type TrendRange = (typeof TREND_RANGES)[number];
