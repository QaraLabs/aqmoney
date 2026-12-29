import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "#/hooks/use-today.ts";
import { firstDatedDay } from "#/lib/ledger.ts";
import { hiddenGroups } from "#/lib/device-preferences.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { ratio, subtractMoney, sumMoney } from "#/lib/money.ts";
import { monthOf, monthsBetween } from "#/lib/month.ts";
import { netWorthByMonth } from "#/lib/net-worth.ts";
import { resolvePeriod } from "#/lib/period.ts";
import type { Period } from "#/lib/period.ts";
import { shiftDate } from "#/lib/rates.ts";
import { ACCOUNT_GROUPS } from "#/shared/api/zenmoney/accounts.ts";
import type { AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import type { BlockId } from "#/lib/layout.ts";
import { m } from "#/shared/i18n/messages.js";

import { balanceHistoryRows, cashflowByMonth } from "../-lib/trends.ts";
import { loanProgress } from "../-lib/loans.ts";
import { BalanceHistory } from "./balance-history.tsx";
import { CashflowChart } from "./cashflow-chart.tsx";
import { LoansCard } from "./loans-card.tsx";
import { NetWorthChart } from "./net-worth-chart.tsx";

// The page's blocks about more than the savings (DESIGN.md, Net worth). Net worth: everything owned and
// owed by month, beside income against expenses with the amount kept, over the page's period; the
// charts draw the months it touches (from the user's month start day), and count only its days.

export const groupLabel = (group: AccountGroup): string =>
  ({
    accounts: m.accounts_group_accounts(),
    savings: m.accounts_group_savings(),
    debts: m.analytics_group_debts(),
    loans: m.accounts_group_loans(),
    reserves: m.accounts_group_reserves(),
  })[group];

/** Undefined until the transactions are read. */
export function useNetWorthBlocks({
  ledger,
  base,
  period,
}: {
  ledger: Ledger;
  /** The currency everything is valued in. */
  base: Instrument;
  period: Period;
}): Partial<Record<BlockId<"networth">, React.ReactNode>> | undefined {
  const locale = useSelector(localeAtom);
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
  const [offGroups, setOffGroups] = useState<ReadonlySet<AccountGroup>>(new Set());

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
    const inPeriod = everything.filter((t) => t.date >= from && t.date < to);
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
      flows: cashflowByMonth(inPeriod, months, ctx),
      history: balanceHistoryRows(all, everything, { from, to }, ctx.rates),
    };
  }, [everything, all, months, ctx, from, to, end, startDay]);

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
  const income = sumMoney(
    base.id,
    data.flows.map((f) => f.income),
  );
  const kept = sumMoney(
    base.id,
    data.flows.map((f) => f.kept),
  );
  const keptShare = ratio(kept, income);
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
            <div className="flex min-h-7 flex-wrap items-center gap-3">
              <ValuedAmount
                value={lastWorth.total}
                rates={lastWorth.rates}
                currency={currency}
                tone={lastWorth.total.units < 0 && !hidden ? "negative" : "plain"}
                size="headline"
                hidden={hidden}
              />
              {change && (
                <DeltaPill tone={hidden ? "neutral" : change.units < 0 ? "negative" : "income"}>
                  <Amount
                    value={change}
                    currency={currency}
                    tone={hidden ? "plain" : change.units < 0 ? "negative" : "income"}
                    size="label"
                    signed
                    hidden={hidden}
                  />
                </DeltaPill>
              )}
            </div>
          )}
          <NetWorthChart
            worth={data.worth}
            currency={currency}
            concealed={concealed}
            off={offGroups}
            onToggle={(group, on) =>
              setOffGroups((prev) => {
                const next = new Set(prev);
                if (on) {
                  next.delete(group);
                } else {
                  next.add(group);
                }
                return next;
              })
            }
          />
        </CardContent>
      </Card>
    ),
    cashflow: (
      <Card>
        <CardHeader>
          <CardTitle>{m.analytics_cashflow()}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex min-h-7 flex-wrap items-center gap-3">
            <Amount
              value={kept}
              currency={currency}
              tone={kept.units < 0 ? "negative" : "income"}
              signed
              size="headline"
            />
            {keptShare !== null && (
              <DeltaPill tone={kept.units < 0 ? "negative" : "income"}>
                {m.analytics_kept_share({ share: formatPercent(keptShare, locale) })}
              </DeltaPill>
            )}
          </div>
          <CashflowChart flows={data.flows} currency={currency} />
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
      />
    ),
  };
}
