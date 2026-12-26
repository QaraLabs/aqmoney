import type { ChartTheme } from "@tanstack/charts";

// Chart paint from the DESIGN.md tokens (Charts, Color), so every chart follows the theme without
// a rebuild: axes and their labels in the faint ink, the grid in `outline`, and several series
// stepping `on-surface` down (80, 55, 35, 20%) before any hue. The series a screen is about takes
// its money colour at the call site.

export const chartTheme: Partial<ChartTheme> = {
  foreground: "var(--on-surface-faint)",
  muted: "var(--on-surface-faint)",
  grid: "var(--outline)",
  background: "transparent",
  palette: ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"],
};

/** The neutral series steps, in order. More series than steps repeat the last one. */
export const NEUTRALS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];
export const neutral = (index: number): string =>
  NEUTRALS[Math.min(index, NEUTRALS.length - 1)] ?? "var(--chart-4)";

/** Money colours as chart paint. */
export const money = {
  income: "var(--income)",
  negative: "var(--negative)",
  savings: "var(--savings)",
  transfer: "var(--transfer)",
  ink: "var(--on-surface)",
  muted: "var(--on-surface-variant)",
} as const;

/** Lines are 2px; an area fills at 12 to 16% of its line, flat. */
export const LINE_WIDTH = 2;
export const AREA_OPACITY = 0.14;

/** The horizontal grid: 1px rules in `outline`, no axis lines, no tick stubs. */
export const grid = { stroke: "var(--outline)", strokeOpacity: 1, strokeWidth: 1 } as const;

/**
 * The plot's frame inside a chart with axes, fixed on every side so the plot never moves sideways
 * when its labels change: a legend chip turning a series off, another period, currency or locale,
 * or hidden figures turn "20M" into "−500K", "−1,5 млн" or "•••", and an automatic margin would
 * follow each of them and shift every bar. The left gutter holds the longest compact label either
 * locale writes at 12px with a minus, "−750 тыс." (59px in Inter), right-aligned 4px off the plot;
 * the bottom is the x-axis band, the top half a label's height over the highest grid line, the
 * right room for the last date label's overhang.
 */
export const AXIS_GUTTER = 64;
export const plotMargin = { top: 8, right: 12, bottom: 24, left: AXIS_GUTTER } as const;

/** Axis tick labels: 12px in the faint ink. */
export const tickLabels = { fontSize: 12, opacity: 1 } as const;

/** The vertical crosshair, in `on-surface-variant`. */
export const crosshairRule = {
  stroke: "var(--on-surface-variant)",
  strokeOpacity: 0.7,
  strokeWidth: 1,
} as const;

/** The dot on a hovered series: filled with the surface, ringed in the series colour. */
export const focusRing = { radius: 4, strokeWidth: 2, fill: "var(--card)" } as const;
