import { useMatchRoute, useSearch } from "@tanstack/react-router";

import { SAVINGS_DEFAULT_PERIOD, TRENDS_DEFAULT_PERIOD, type PeriodPreset } from "#/lib/period.ts";

/**
 * The search a move to another screen carries (DESIGN.md, Period control), whatever makes the move:
 * the rail, a screen's shortcut, the command menu. The selected accounts go everywhere. The month
 * goes between the screens that show a month (Overview, Breakdown, Plans), with what it is
 * compared with where that is shown. The span goes between Savings and Trends, named even when it
 * is the default of the screen left, as the two have different defaults.
 */
export function useScreenSearch() {
  const matchRoute = useMatchRoute();
  const { accounts, month, compare, period, from, to } = useSearch({ strict: false });
  const shown: PeriodPreset | undefined = matchRoute({ to: "/savings" })
    ? SAVINGS_DEFAULT_PERIOD
    : matchRoute({ to: "/trends" })
      ? TRENDS_DEFAULT_PERIOD
      : undefined;
  // Transactions has a period of its own under the same params; it is not carried
  const span = (fallback: PeriodPreset) => {
    if (shown === undefined) return { accounts };
    if (from !== undefined && to !== undefined) return { accounts, from, to };
    const preset = period ?? shown;
    return { accounts, period: preset === fallback ? undefined : preset };
  };
  return {
    accounts: { accounts },
    month: { accounts, month, compare },
    plan: { accounts, month },
    savings: span(SAVINGS_DEFAULT_PERIOD),
    trends: span(TRENDS_DEFAULT_PERIOD),
  };
}
