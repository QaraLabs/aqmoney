import { shiftUnit, unitStart } from "@aqmoney/core/lib/month.ts";
import type { Month, PeriodUnit } from "@aqmoney/core/lib/month.ts";

// What the Breakdown page can show, as its search params spell it (DESIGN.md, Breakdown).

export const BREAKDOWN_KINDS = ["expense", "income"] as const;
export const BREAKDOWN_GROUPINGS = ["category", "payee"] as const;
export const BREAKDOWN_CHARTS = ["donut", "trend", "tiles", "bubbles", "flow"] as const;
export type BreakdownView = (typeof BREAKDOWN_CHARTS)[number];
export type BreakdownGrouping = (typeof BREAKDOWN_GROUPINGS)[number];

/** How many periods the strip and the trend chart show. */
export const STRIP_PERIODS: Record<PeriodUnit, number> = { month: 12, quarter: 12, year: 6 };

/**
 * The last period of the strip, which has the chosen one in it: up to half of it after the chosen
 * one, never the future.
 */
export function stripEnd(month: Month, now: Month, unit: PeriodUnit = "month"): Month {
  const chosen = unitStart(month, unit);
  const current = unitStart(now, unit);
  const later = shiftUnit(chosen, STRIP_PERIODS[unit] / 2, unit);
  return later < current ? later : chosen > current ? chosen : current;
}
