import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Stat, StatLabel, StatValue } from "#/components/stat.tsx";
import { Button } from "#/components/ui/button.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { monthRange } from "@aqmoney/core/lib/month.ts";
import { monthSummary } from "@aqmoney/core/lib/month-summary.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { matchesFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import { useRateTable } from "@aqmoney/core/shared/api/rates/queries.ts";
import { accountGroup, otherHolder } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { sidesOf } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { balanceOf, joinedBalance } from "@aqmoney/core/accounts-panel/panel.ts";
import { BalanceDialog } from "./balance-dialog.tsx";

// What stands over an account's transactions on a phone (DESIGN.md, Phones): its logo, its name and
// what it holds, by currency where it holds several. A press on a balance sets it.
export function AccountHead({
  account,
  ledger,
  month: showMonth,
}: {
  /** A joined account's main one. */
  account: Account;
  ledger: Ledger;
  /** Also what this month brought and took, while the list is not cut to a period of its own. */
  month: boolean;
}) {
  const [setting, setSetting] = useState<Account>();
  const group = accountGroup(account);
  const hidden = useSelector(hiddenGroups.atom).includes(group);
  const sides = sidesOf(account, ledger.joined);
  const whole = ledger.joined.get(account.id);
  const base = ledger.instruments.get(ledger.currency);
  // as in the panel: dots stay private, a closed account is closed, another member's is theirs
  const settable =
    !hidden && !account.archive && otherHolder(account, ledger.users, ledger.user.id) === undefined;
  const total = whole ? joinedBalance(whole, ledger.instruments).money : balanceOf(account);
  const amount = (
    <Amount
      value={total}
      currency={ledger.currencyOf(total.instrument)}
      size="display"
      tone={total.units < 0 && !hidden ? "negative" : "plain"}
      hidden={hidden}
    />
  );
  return (
    <div className="flex flex-col items-center gap-5 pt-6 pb-4">
      <div className="flex max-w-full flex-col items-center gap-1 text-center">
        <span className="mb-2 flex size-16 items-center justify-center rounded-3xl bg-surface-raised">
          <AccountGlyph account={account} savings={group === "savings"} />
        </span>
        <h1 className="type-title">{account.title}</h1>
        {settable && sides.length === 1 ? (
          <Button variant="ghost" size="lg" onClick={() => setSetting(account)}>
            <span className="sr-only">{m.balance_update({ account: account.title })}</span>
            {amount}
          </Button>
        ) : (
          amount
        )}
        {sides.length > 1 && (
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {sides.map((side) => (
              <Button
                key={side.id}
                variant="secondary"
                size="sm"
                disabled={!settable}
                onClick={() => setSetting(side)}
              >
                <span className="sr-only">{m.balance_update({ account: side.title })}</span>
                <Amount
                  value={balanceOf(side)}
                  currency={ledger.currencyOf(side.instrument)}
                  hidden={hidden}
                />
              </Button>
            ))}
          </div>
        )}
      </div>
      {showMonth && base && (
        <MonthTiles ids={sides.map((side) => side.id)} ledger={ledger} base={base} />
      )}
      {setting && (
        <BalanceDialog account={setting} ledger={ledger} onClose={() => setSetting(undefined)} />
      )}
    </div>
  );
}

/** This month on the account, by the same sums as the figures over a chosen period (`PeriodFigures`). */
function MonthTiles({
  ids,
  ledger,
  base,
}: {
  ids: Array<string>;
  ledger: Ledger;
  base: Instrument;
}) {
  const locale = useSelector(localeAtom);
  const startDay = ledger.user.monthStartDay;
  const today = useToday();
  const month = useCurrentMonth(startDay);
  const { from, to } = monthRange(month, startDay);
  const rows = useTransactions({ from, to }).data;
  const rates = useRateTable({ ledger, base, first: from, last: shiftDate(to, -1), today }).table;
  const key = ids.join();
  const { income, expenses } = useMemo(
    () =>
      monthSummary(
        (rows ?? []).filter(
          (t) => t.date <= today && matchesFilters(t, { accounts: key.split(",") }, ledger),
        ),
        [],
        {
          accountsById: ledger.accountsById,
          tagsById: ledger.tagsById,
          merchantsById: ledger.merchantsById,
          rates,
          monthStartDay: startDay,
        },
      ),
    [rows, key, ledger, rates, startDay, today],
  );
  const currency = ledger.currencyOf(ledger.currency);
  return (
    <div className="w-full">
      <p className="pb-2 type-label text-muted-foreground">{formatMonth(month, locale)}</p>
      <div className="grid grid-cols-2 gap-3 *:rounded-2xl *:bg-surface-raised *:p-4">
        <Stat>
          <StatLabel>{m.overview_income()}</StatLabel>
          <StatValue>
            <Amount value={income.total} currency={currency} tone="income" size="title" />
          </StatValue>
        </Stat>
        <Stat>
          <StatLabel>{m.overview_expenses()}</StatLabel>
          <StatValue>
            <Amount value={expenses.total} currency={currency} size="title" />
          </StatValue>
        </Stat>
      </div>
    </div>
  );
}
