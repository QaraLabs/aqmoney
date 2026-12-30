import { monthEnd } from "#/lib/breakdown.ts";
import { balanceHistory } from "#/lib/ledger.ts";
import { sumMoney } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import type { Month } from "#/lib/month.ts";
import { convertAt, noteOf } from "#/lib/rates.ts";
import type { RateNote, RateTable, Valued } from "#/lib/rates.ts";
import { ACCOUNT_GROUPS, accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Account, AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

export interface NetWorthDay {
  /** The balances are at the end of this day. */
  readonly date: string;
  /** Converted value per account group, every group present (zero when empty). Loans and owed debts are negative. */
  readonly byGroup: ReadonlyMap<AccountGroup, Money>;
  readonly total: Money;
  readonly rates: RateNote;
}

export interface NetWorthMonth extends NetWorthDay {
  readonly month: Month;
}

/**
 * Net worth at the end of each day, by account group, including any reserves.
 * Pass every account but service ones, archived too: an archived account held money while it was in use, and counts
 * as zero after its last transaction (`balanceHistory`), so today's total is the accounts panel's.
 */
export function netWorthOn(
  accounts: ReadonlyArray<Account>,
  transactions: ReadonlyArray<Transaction>,
  dates: ReadonlyArray<string>,
  rates: RateTable,
): Array<NetWorthDay> {
  const history = balanceHistory(accounts, transactions, dates);
  return dates.map((date, i) => {
    const byGroup = new Map<AccountGroup, Money>(
      ACCOUNT_GROUPS.map((g) => [g, { units: 0, instrument: rates.base }]),
    );
    const used: Array<Valued> = [];
    for (const a of accounts) {
      const balance = history.get(a.id)?.[i];
      if (!balance || balance.units === 0) {
        continue;
      }
      const valued = convertAt(balance, date, rates);
      used.push(valued);
      const group = accountGroup(a);
      const sum = byGroup.get(group)?.units ?? 0;
      byGroup.set(group, { units: sum + valued.money.units, instrument: rates.base });
    }
    return {
      date,
      byGroup,
      total: sumMoney(rates.base, byGroup.values()),
      rates: noteOf(used),
    };
  });
}

/**
 * `netWorthOn` at each month's end. `end` is the last day read, today or a period's earlier last day: a month
 * running past it is read on it.
 */
export function netWorthByMonth(
  accounts: ReadonlyArray<Account>,
  transactions: ReadonlyArray<Transaction>,
  months: ReadonlyArray<Month>,
  rates: RateTable,
  end: string,
  startDay: number,
): Array<NetWorthMonth> {
  const dates = months.map((m) => monthEnd(m, end, startDay));
  const days = netWorthOn(accounts, transactions, dates, rates);
  return months.flatMap((month, i) => {
    const day = days[i];
    return day ? [{ month, ...day }] : [];
  });
}
