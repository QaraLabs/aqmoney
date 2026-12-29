import { negate, sumMoney, totalConverted } from "#/lib/money.ts";
import type { InstrumentId, Money, Rate } from "#/lib/money.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";

import { balanceOf } from "./panel.ts";
import type { Debts } from "./panel.ts";

export interface BalanceSlice {
  /** Sum of positive balances, in the main currency. */
  readonly positive: Money;
  /** Sum of negative balances (negative or zero), in the main currency. */
  readonly negative: Money;
  /** `positive + negative`, in the main currency. */
  readonly net: Money;
}

export interface CurrencySlice {
  readonly instrument: InstrumentId;
  /** Sum of positive open balances in this currency's own units. */
  readonly native: Money;
  /** Converted into the main currency at current rates. */
  readonly converted: Money;
  /** Share of total positive holdings (`0..1`). */
  readonly share: number;
}

export interface AccountsReport {
  readonly inBalance: BalanceSlice;
  readonly allAccounts: BalanceSlice;
  readonly debts: {
    readonly owedToMe: Money;
    readonly iOwe: Money;
    readonly net: Money;
  };
  readonly currencies: ReadonlyArray<CurrencySlice>;
}

function summarize(
  accounts: ReadonlyArray<Account>,
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): BalanceSlice {
  const balances = accounts.map(balanceOf);
  const positive = totalConverted(
    currency,
    balances.filter((b) => b.units > 0),
    rates,
  ).money;
  const negative = totalConverted(
    currency,
    balances.filter((b) => b.units < 0),
    rates,
  ).money;
  return {
    positive,
    negative,
    net: sumMoney(currency, [positive, negative]),
  };
}

/**
 * Structure of open accounts and debts: in-balance accounts vs all accounts (positive, negative,
 * net), person debts (owed to me vs I owe), and distribution of positive holdings by currency.
 */
export function accountsReport(
  accounts: ReadonlyArray<Account>,
  debts: Debts,
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): AccountsReport {
  const open = accounts.filter((a) => !a.archive && a.type !== "debt");
  const counted = open.filter((a) => a.inBalance);

  const byCurrency = new Map<InstrumentId, Array<Money>>();
  for (const a of open) {
    const b = balanceOf(a);
    if (b.units <= 0) {
      continue;
    }
    byCurrency.set(a.instrument, [...(byCurrency.get(a.instrument) ?? []), b]);
  }

  const rawCurrencies = [...byCurrency.entries()].map(([instrument, amounts]) => {
    const native = sumMoney(instrument, amounts);
    const converted = totalConverted(currency, [native], rates).money;
    return { instrument, native, converted };
  });
  const totalPositiveUnits = rawCurrencies.reduce((sum, item) => sum + item.converted.units, 0);
  const currencies: Array<CurrencySlice> = rawCurrencies
    .map((item) => ({
      ...item,
      share: totalPositiveUnits > 0 ? item.converted.units / totalPositiveUnits : 0,
    }))
    .sort((a, b) => b.converted.units - a.converted.units);

  return {
    inBalance: summarize(counted, currency, rates),
    allAccounts: summarize(open, currency, rates),
    debts: {
      owedToMe: debts.owedToMe,
      iOwe: debts.iOwe,
      net: sumMoney(currency, [debts.owedToMe, negate(debts.iOwe)]),
    },
    currencies,
  };
}
