import { useMemo } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { StatCard, StatCards, StatLabel, StatValue } from "#/components/stat.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { subtractMoney } from "@aqmoney/core/lib/money.ts";
import { monthSummary } from "@aqmoney/core/lib/month-summary.ts";
import { useRateTable } from "@aqmoney/core/shared/api/rates/queries.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// What the listed transactions spent and earned, over the list. The same sums as the Overview's
// figures (`monthSummary`), so a month reads the same in both.
export function PeriodFigures(props: {
  transactions: ReadonlyArray<Transaction>;
  ledger: Ledger;
  /** The first and last day listed. */
  range: { first: string; last: string };
  today: string;
}) {
  const base = props.ledger.instruments.get(props.ledger.currency);
  return base && <Figures {...props} base={base} />;
}

function Figures({
  transactions,
  ledger,
  range: { first, last },
  today,
  base,
}: React.ComponentProps<typeof PeriodFigures> & { base: Instrument }) {
  const rates = useRateTable({ ledger, base, first, last, today }).table;
  const { income, expenses } = useMemo(
    () =>
      monthSummary(
        transactions.filter((t) => t.date <= today),
        [],
        {
          accountsById: ledger.accountsById,
          tagsById: ledger.tagsById,
          merchantsById: ledger.merchantsById,
          rates,
          monthStartDay: ledger.user.monthStartDay,
        },
      ),
    [transactions, today, ledger, rates],
  );
  const currency = ledger.currencyOf(ledger.currency);
  const net = subtractMoney(income.total, expenses.total);
  return (
    <StatCards className="max-sm:pt-4">
      <StatCard>
        <StatLabel>{m.overview_day_spent()}</StatLabel>
        <StatValue>
          <Amount value={expenses.total} currency={currency} size="title" />
        </StatValue>
      </StatCard>
      <StatCard>
        <StatLabel>{m.overview_day_earned()}</StatLabel>
        <StatValue>
          <Amount value={income.total} currency={currency} tone="income" size="title" />
        </StatValue>
      </StatCard>
      <StatCard>
        <StatLabel>{m.analytics_kept()}</StatLabel>
        <StatValue>
          <Amount
            value={net}
            currency={currency}
            tone={net.units < 0 ? "negative" : "plain"}
            size="title"
          />
        </StatValue>
      </StatCard>
    </StatCards>
  );
}
