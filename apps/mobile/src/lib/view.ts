import { createAtom, useSelector } from "@tanstack/react-store";
import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useEffectEvent } from "react";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth } from "@aqmoney/core/hooks/use-today.ts";
import { monthRange } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { NO_FILTERS, onlyFilter, soleAccount } from "@aqmoney/core/lib/transaction-filters.ts";
import type { RowFilter, TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";

// What the screens show, where the web app has its URL: the month Budget and Analytics share, and what narrows the
// list of transactions. It lasts while the app runs, and a new sign-in starts over.

/** Null for the month running now, so an app left open moves on with the calendar. */
const monthAtom = createAtom<Month | null>(null);

export function useMonth(ledger: Ledger) {
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const month = useSelector(monthAtom) ?? now;
  const show = useCallback((next: Month) => monthAtom.set(next === now ? null : next), [now]);
  return { month, now, show };
}

export interface ListView {
  readonly q: string;
  readonly filters: TransactionFilters;
  /** The days the list is narrowed to, both included. */
  readonly days: { readonly from: string; readonly to: string } | null;
}

const EVERYTHING: ListView = { q: "", filters: NO_FILTERS, days: null };
export const listAtom = createAtom<ListView>(EVERYTHING);
export const useList = (): ListView => useSelector(listAtom);

export const changeList = (next: Partial<ListView>) =>
  listAtom.set((view) => ({ ...view, ...next }));
export const setFilters = (next: TransactionFilters) =>
  listAtom.set((view) => ({ ...view, filters: { ...view.filters, ...next } }));

/** Shows only this in the list: every other filter, the search and the days go. */
export const showOnly = (filters: TransactionFilters, days: ListView["days"] = null) =>
  listAtom.set({ q: "", filters: { ...NO_FILTERS, ...filters }, days });

/** Shows only this in the list, in one month's days. */
export function showMonth(filters: TransactionFilters, month: Month, ledger: Ledger) {
  const { from, to } = monthRange(month, ledger.user.monthStartDay);
  showOnly(filters, { from, to: shiftDate(to, -1) });
}

/** One of a transaction's own filters, in the days already on show. */
export function showLike(filter: RowFilter) {
  const { q: _, ...filters } = onlyFilter(filter);
  listAtom.set((view) => ({ q: "", filters, days: view.days }));
}

export function resetView() {
  monthAtom.set(null);
  listAtom.set(EVERYTHING);
}

/** The one account the list is narrowed to. */
export const openAccount = (filters: TransactionFilters, ledger: Ledger): Account | undefined =>
  ledger.accountsById.get(soleAccount(filters, ledger.joined) ?? "");

const again = new Set<() => void>();
/** The open tab was tapped again. */
export const tapAgain = () => again.forEach((run) => run());

/** Runs when this screen's tab is tapped while it is open. */
export function useTapAgain(run: () => void) {
  const focused = useIsFocused();
  const latest = useEffectEvent(run);
  useEffect(() => {
    if (!focused) {
      return;
    }
    const listener = () => latest();
    again.add(listener);
    return () => void again.delete(listener);
  }, [focused]);
}
