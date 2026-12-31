import type { Ledger } from "#/hooks/use-ledger.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { csvText } from "./csv.ts";
import { categoryOf, isUndated } from "./ledger.ts";
import { toDecimalString, toUnits } from "./money.ts";
import { compareDates } from "./month.ts";

// Transactions as a CSV file, built in the browser (Settings, Export). One row per transaction with
// both of its sides as ZenMoney stores them: the account money left and the account it reached,
// each with its own amount and currency, so a transfer stays a transfer and nothing is converted.
// A side that moved nothing (the income side of an expense) is left blank, and so is the date of an
// opening amount, which has none; those rows come first. Amounts are plain
// decimals with a point, so a spreadsheet in any locale reads them as numbers.

export function transactionsCsv(transactions: Iterable<Transaction>, ledger: Ledger): string {
  const side = (account: string | null, amount: number, instrument: number) =>
    amount === 0
      ? ["", "", ""]
      : [
          ledger.accountsById.get(account ?? "")?.title ?? "",
          toDecimalString(toUnits(amount)),
          ledger.currencyOf(instrument).shortTitle,
        ];
  const rows: Array<Array<string>> = [
    [
      m.export_csv_date(),
      m.export_csv_outcome_account(),
      m.export_csv_outcome_amount(),
      m.export_csv_outcome_currency(),
      m.export_csv_income_account(),
      m.export_csv_income_amount(),
      m.export_csv_income_currency(),
      m.export_csv_category(),
      m.export_csv_payee(),
      m.export_csv_comment(),
    ],
  ];
  // oldest first, the order a spreadsheet expects; within a day, by creation as the list shows it
  const chronological = [...transactions].sort(
    (a, b) => compareDates(a.date, b.date) || a.created - b.created,
  );
  for (const t of chronological) {
    const merchant = t.merchant === null ? undefined : ledger.merchantsById.get(t.merchant);
    rows.push([
      // an opening amount has no date; 1970-01-01 is only how ZenMoney stores that
      isUndated(t) ? "" : t.date,
      ...side(t.outcomeAccount, t.outcome, t.outcomeInstrument),
      ...side(t.incomeAccount, t.income, t.incomeInstrument),
      categoryOf(t, ledger.tagsById)?.title ?? "",
      merchant?.title ?? t.payee ?? "",
      t.comment ?? "",
    ]);
  }
  return csvText(rows);
}
