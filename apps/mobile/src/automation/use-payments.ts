import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { useCompanies } from "@aqmoney/core/shared/api/zenmoney/companies.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { bankNames } from "#/lib/bank-logos.gen.ts";

import type { MatchContext } from "./match.ts";
import { judge } from "./payments.ts";
import { cardLinksAtom, paymentsAtom, refusedAtom } from "./store.ts";

const BUNDLED_BANK_NAMES: ReadonlyMap<number, string> = new Map(
  bankNames.map(([id, name]) => [id, name]),
);

/** Matching inputs shared by verdict evaluation and the review screen. */
export function useMatchContext(): MatchContext {
  const links = useSelector(cardLinksAtom);
  const companies = useCompanies().data;
  return useMemo(
    () => ({
      links: new Map(links.map((item) => [item.key, item.account])),
      companies,
      bankNames: BUNDLED_BANK_NAMES,
    }),
    [links, companies],
  );
}

/** What to do with each payment that came in, and the year of transactions it was compared with. */
export function useVerdicts(ledger: Ledger) {
  const payments = useSelector(paymentsAtom);
  const history = useTransactions({ from: shiftDate(useToday(), -365) }).data;
  const context = useMatchContext();
  const verdicts = useMemo(
    () => (history && payments.length > 0 ? judge(payments, history, ledger, context) : []),
    [payments, history, ledger, context],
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
