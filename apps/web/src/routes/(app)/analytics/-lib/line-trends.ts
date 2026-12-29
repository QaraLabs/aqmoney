import { change, fromUnits, subtractMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";

// What changed (DESIGN.md, Breakdown): every line that had anything in the last six months, with
// its months up to the chosen one, its change against what the month is compared with, and the
// shape of those six months, so one lumpy month does not read as a trend.

export const TREND_PATTERNS = ["growing", "falling", "volatile", "steady"] as const;
export type TrendPattern = (typeof TREND_PATTERNS)[number];

/** What a month needs to give for this: its groups, keyed by line. */
interface Line {
  readonly key: string;
  readonly total: Money;
}
interface MonthLines<G extends Line> {
  readonly month: Month;
  readonly total: Money;
  readonly groups: ReadonlyArray<G>;
}

export interface LineTrend<G extends Line = Line> {
  /** The line's latest group, for its name, chip and colour. */
  readonly group: G;
  /** Its total in each month up to the chosen one, oldest first; zero where it had nothing. */
  readonly series: ReadonlyArray<Money>;
  /** The chosen month against what it is compared with. */
  readonly delta: Money;
  /** Relative change; null when it had nothing there. */
  readonly change: number | null;
  readonly pattern: TrendPattern;
}

/** How many months the pattern reads. */
export const PATTERN_MONTHS = 6;

/**
 * The shape of a line's last months: steady when it barely moves around its mean (spread under a
 * fifth of it); growing or falling when a straight line explains at least half of the movement;
 * up and down otherwise. A shape, not money: it reads plain numbers, and nothing it computes is
 * shown as an amount.
 */
export function patternOf(values: ReadonlyArray<number>): TrendPattern {
  const n = values.length;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const deviations = values.map((v) => v - mean);
  const total = deviations.reduce((s, d) => s + d * d, 0);
  if (mean === 0 || Math.sqrt(total / n) < Math.abs(mean) * 0.2) {
    return "steady";
  }
  const xMean = (n - 1) / 2;
  const xs = values.map((_, i) => i - xMean);
  const slope =
    xs.reduce((s, x, i) => s + x * (deviations[i] ?? 0), 0) / xs.reduce((s, x) => s + x * x, 0);
  const explained =
    1 - xs.reduce((s, x, i) => s + ((deviations[i] ?? 0) - slope * x) ** 2, 0) / total;
  if (explained < 0.5) {
    return "volatile";
  }
  return slope > 0 ? "growing" : "falling";
}

/**
 * Every line with anything in the `PATTERN_MONTHS` months up to `selected`, grouped by pattern in
 * `TREND_PATTERNS`' order and, within one, by the size of its change: growth first where it grew,
 * the largest fall first where it fell. `months` are consecutive, oldest first.
 */
export function lineTrends<G extends Line>(
  months: ReadonlyArray<MonthLines<G>>,
  selected: Month,
  /** Each line's total in what the month is compared with (`periodTotals`); missing, zero. */
  compared: ReadonlyMap<string, Money>,
): Array<LineTrend<G>> {
  const upTo = months.filter((b) => b.month <= selected);
  const current = upTo.at(-1);
  if (!current) {
    return [];
  }
  const zero: Money = { units: 0, instrument: current.total.instrument };
  const recent = upTo.slice(-PATTERN_MONTHS);
  // the latest group of each line, so a line keeps the name it had last
  const latest = new Map<string, G>();
  for (const b of recent) {
    for (const g of b.groups) {
      latest.set(g.key, g);
    }
  }

  const trends = [...latest].map(([key, group]): LineTrend<G> => {
    const series = upTo.map((b) => b.groups.find((g) => g.key === key)?.total ?? zero);
    const now = series.at(-1) ?? zero;
    const before = compared.get(key) ?? zero;
    return {
      group,
      series,
      delta: subtractMoney(now, before),
      change: change(now, before),
      pattern: patternOf(series.slice(-PATTERN_MONTHS).map((m) => fromUnits(m.units))),
    };
  });
  const rank = (t: LineTrend<G>) =>
    t.pattern === "growing"
      ? -t.delta.units
      : t.pattern === "falling"
        ? t.delta.units
        : -Math.abs(t.delta.units);
  return trends.sort(
    (a, b) =>
      TREND_PATTERNS.indexOf(a.pattern) - TREND_PATTERNS.indexOf(b.pattern) || rank(a) - rank(b),
  );
}
