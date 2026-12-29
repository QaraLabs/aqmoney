import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

const COMMON = ["USD", "EUR", "RUB", "CNY", "GBP", "KZT", "KGS", "UZS", "TRY"];

/** Common quotes first, then the reader's other currencies, including past transactions. */
export function rateCurrencies(
  {
    currency,
    instruments,
    accountsById,
  }: Pick<Ledger, "currency" | "instruments" | "accountsById">,
  transactions: ReadonlyArray<Pick<Transaction, "incomeInstrument" | "outcomeInstrument">>,
) {
  const used = new Set<number>();
  for (const a of accountsById.values()) {
    used.add(a.instrument);
  }
  for (const t of transactions) {
    used.add(t.incomeInstrument).add(t.outcomeInstrument);
  }

  const available = [...instruments.values()].filter((i) => i.id !== currency);
  const common = COMMON.flatMap((code) => available.filter((i) => i.shortTitle === code));
  const other = available
    .filter((i) => used.has(i.id) && !COMMON.includes(i.shortTitle))
    .sort((a, b) => a.shortTitle.localeCompare(b.shortTitle));
  return [...common, ...other];
}
