import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";
import { labs, lifeEvents } from "@aqmoney/core/lib/device-preferences.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { eventExpense, inEvent } from "../events/-lib/events.ts";

// The report and every drill-down exclude the same live expenses and refunds. An event can overlap another.
export function useEventExclusion(ledger: Ledger, withoutEvents: boolean | undefined) {
  const on = useSelector(labs.atom, (labs) => labs.includes("events"));
  const events = useSelector(lifeEvents.atom);
  return useMemo(() => {
    if (!on || !withoutEvents || !events.length) {
      return undefined;
    }
    const has = events.map(inEvent);
    return (t: Transaction) =>
      has.some((inOne) => inOne(t)) && eventExpense(t, ledger) !== undefined;
  }, [on, withoutEvents, events, ledger]);
}
