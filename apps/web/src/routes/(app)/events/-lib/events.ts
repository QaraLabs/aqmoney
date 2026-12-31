import type { LifeEvent } from "@aqmoney/core/lib/device-preferences.ts";
import { categoryOf, flowOf } from "@aqmoney/core/lib/ledger.ts";
import { subtractMoney, sumMoney } from "@aqmoney/core/lib/money.ts";
import { convertAt, noteOf } from "@aqmoney/core/lib/rates.ts";
import type { RateTable, Valued } from "@aqmoney/core/lib/rates.ts";
import type { Lookups } from "@aqmoney/core/lib/transaction-query.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

export function eventExpense(t: Transaction, ledger: Lookups) {
  const flow = flowOf(t, ledger.accountsById, ledger.tagsById);
  return flow?.side === "expense" ? flow.amount : undefined;
}

// Read the current rows each time: a deleted purchase or one corrected to a transfer stops counting.
export function eventSummary(
  event: LifeEvent,
  byId: ReadonlyMap<string, Transaction>,
  ledger: Lookups,
  rates: RateTable,
  today: string,
) {
  const byCategory = new Map<string, Array<Valued>>();
  const rows: Array<Transaction> = [];
  for (const id of new Set(event.transactions)) {
    const t = byId.get(id);
    if (!t) {
      continue;
    }
    const amount = eventExpense(t, ledger);
    if (!amount) {
      continue;
    }
    rows.push(t);
    const key = categoryOf(t, ledger.tagsById)?.id ?? "";
    const group = byCategory.get(key) ?? [];
    group.push(convertAt(amount, t.date, rates));
    byCategory.set(key, group);
  }
  const categories = Array.from(byCategory, ([id, items]) => ({
    id,
    value: sumMoney(
      rates.base,
      items.map((i) => i.money),
    ),
    rates: noteOf(items),
  })).sort((a, b) => b.value.units - a.value.units);
  const total = sumMoney(
    rates.base,
    categories.map((g) => g.value),
  );
  const budget = event.budget && convertAt(event.budget, today, rates);
  return {
    event,
    rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
    total,
    categories,
    rates: noteOf(categories.map((g) => g.rates)),
    budget,
    remaining: budget && subtractMoney(budget.money, total),
  };
}
