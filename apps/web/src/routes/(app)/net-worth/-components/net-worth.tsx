import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { firstDatedDay } from "@aqmoney/core/lib/ledger.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { subtractMoney } from "@aqmoney/core/lib/money.ts";
import { monthOf, monthsBetween } from "@aqmoney/core/lib/month.ts";
import { netWorthByMonth } from "@aqmoney/core/lib/net-worth.ts";
import { resolvePeriod } from "@aqmoney/core/lib/period.ts";
import type { Period } from "@aqmoney/core/lib/period.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { ACCOUNT_GROUPS } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { BlockId } from "@aqmoney/core/lib/layout.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { balanceHistoryRows } from "../-lib/trends.ts";
import { loanProgress } from "../-lib/loans.ts";
import { interestTagIds } from "@aqmoney/core/lib/interest.ts";
import { wealthDays } from "../-lib/wealth.ts";
import { BalanceHistory } from "./balance-history.tsx";
import { LoansCard } from "./loans-card.tsx";
import { WorthHeadline } from "./worth-headline.tsx";
import { WorthChange, WorthLanes } from "./worth.tsx";

// The page's blocks about more than the savings (DESIGN.md, Net worth). Net worth: everything owned and
// owed over the page's period and what moved it, and the accounts it was in (`worth.tsx`); then the loans and
// the balance history.

/** Undefined until the transactions are read. */
export function useNetWorthBlocks({
  ledger,
  base,
  period,
  openable,
  onOpen,
}: {
  ledger: Ledger;
  /** The currency everything is valued in. */
  base: Instrument;
  period: Period;
  /** The accounts their history opens. */
  openable: ReadonlySet<string>;
  onOpen: (account: string) => void;
}): Partial<Record<BlockId<"networth">, React.ReactNode>> | undefined {
  // the groups whose balances are hidden on this device (DESIGN.md, Hiding balances)
  const hiddenList = useSelector(hiddenGroups.atom);
  const concealed = useMemo(
    () => new Set(ACCOUNT_GROUPS.filter((g) => hiddenList.includes(g))),
    [hiddenList],
  );
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  const all = useMemo(() => [...ledger.accountsById.values()], [ledger]);
  const interestTags = useMemo(() => interestTagIds(ledger.tags), [ledger]);

  const markers = useReminderMarkers().data;
  const loansHidden = useSelector(hiddenGroups.atom, (groups) => groups.includes("loans"));
  const transactions = useTransactions().data;
  const first = useMemo(() => firstDatedDay(transactions ?? []), [transactions]);
  const { from, to } = resolvePeriod(period, { today, first });
  // the period's last day, today at the latest: the last month's balance is read on it
  const end = shiftDate(to, -1);
  const months = useMemo(
    () => monthsBetween(monthOf(from, startDay), monthOf(end, startDay)),
    [from, end, startDay],
  );
  const opens = months[0] ?? now;
  const { all: everything, ctx } = useAnalyticsData(ledger, base, opens, now, today);

  const data = useMemo(() => {
    if (!everything) {
      return null;
    }
    // the change is counted from the evening before the first day, so a week shows that week's
    const before = shiftDate(from, -1);
    return {
      opening: netWorthByMonth(
        all,
        everything,
        [monthOf(before, startDay)],
        ctx.rates,
        before,
        startDay,
      )[0],
      worth: netWorthByMonth(all, everything, months, ctx.rates, end, startDay),
      days: wealthDays({
        accounts: all,
        transactions: everything,
        period: { from, to },
        ctx,
        interestTags,
      }),
      history: balanceHistoryRows(all, everything, { from, to }, ctx.rates),
    };
  }, [everything, all, months, ctx, from, to, end, startDay, interestTags]);

  const loans = useMemo(
    () => (everything && markers ? loanProgress(all, everything, markers, today) : []),
    [all, everything, markers, today],
  );

  if (!data) {
    return undefined;
  }
  const currency = ledger.currencyOf(base.id);
  const lastWorth = data.worth.at(-1);
  const change =
    lastWorth && data.opening ? subtractMoney(lastWorth.total, data.opening.total) : null;
  // net worth includes every group, so it is dots while any group in it is hidden
  const hidden = data.worth.some((w) =>
    [...concealed].some((g) => (w.byGroup.get(g)?.units ?? 0) !== 0),
  );
  return {
    networth: (
      <Card>
        <CardHeader>
          <CardTitle>{m.block_net_worth()}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {lastWorth && (
            <WorthHeadline
              total={lastWorth.total}
              rates={lastWorth.rates}
              change={change}
              gain="income"
              currency={currency}
              hidden={hidden}
            />
          )}
          <WorthChange days={data.days} startDay={startDay} currency={currency} hidden={hidden} />
        </CardContent>
      </Card>
    ),
    // one account has nothing to flow to
    flow: data.days.accounts.size > 1 && (
      <Card>
        <CardHeader>
          <CardTitle>{m.worth_chart_flow()}</CardTitle>
        </CardHeader>
        <CardContent>
          <WorthLanes days={data.days} ledger={ledger} currency={currency} concealed={concealed} />
        </CardContent>
      </Card>
    ),
    loans: loans.length > 0 && <LoansCard loans={loans} ledger={ledger} hidden={loansHidden} />,
    balances: (
      <BalanceHistory
        history={data.history}
        ledger={ledger}
        currency={currency}
        concealed={concealed}
        openable={openable}
        onOpen={onOpen}
      />
    ),
  };
}
