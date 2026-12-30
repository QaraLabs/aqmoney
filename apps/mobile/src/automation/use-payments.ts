import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { judge } from "./payments.ts";
import { paymentsAtom, refusedAtom } from "./store.ts";

/** What to do with each payment that came in, and the year of transactions it was compared with. */
export function useVerdicts(ledger: Ledger) {
  const payments = useSelector(paymentsAtom);
  const history = useTransactions({ from: shiftDate(useToday(), -365) }).data;
  const verdicts = useMemo(
    () => (history && payments.length > 0 ? judge(payments, history, ledger) : []),
    [payments, history, ledger],
  );
  return { verdicts, history };
}

/** The payments that wait for the reader. */
export function useReview(ledger: Ledger) {
  const { verdicts } = useVerdicts(ledger);
  const refused = useSelector(refusedAtom);
  return verdicts.filter(
    ({ type, payment }) => type === "duplicate" || type === "check" || refused.has(payment.id),
  );
}
