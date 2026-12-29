import { useMatchRoute, useSearch } from "@tanstack/react-router";

/**
 * The search a move to another screen carries (DESIGN.md, Period control), whatever makes the move:
 * the rail, a screen's shortcut, the command menu. The selected accounts go everywhere. The month
 * goes between the screens that show a month (Overview, Breakdown, Budget), with what it is
 * compared with where that is shown. Net worth keeps its own span.
 */
export function useScreenSearch() {
  const matchRoute = useMatchRoute();
  const { accounts, month, compare, period, from, to } = useSearch({ strict: false });
  return {
    accounts: { accounts },
    month: { accounts, month, compare },
    budget: { accounts, month },
    // Transactions has a period of its own under the same params; it is not carried
    networth: matchRoute({ to: "/net-worth" }) ? { accounts, period, from, to } : { accounts },
  };
}
