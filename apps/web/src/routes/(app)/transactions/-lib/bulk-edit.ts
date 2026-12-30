import type { Merchant } from "@aqmoney/core/shared/api/zenmoney/merchants.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

// One category or payee set on many transactions at once. Only income and expenses take them: a
// transfer has no category and a debt's payee is the person, so those rows keep theirs.

export interface BulkChange {
  /** Replaces the row's categories. */
  readonly category?: string;
  readonly merchant?: Merchant;
}

/** The rows that change, ready to save; income and expenses only. */
export function bulkEdit(rows: ReadonlyArray<Transaction>, change: BulkChange): Array<Transaction> {
  const { category, merchant } = change;
  return rows.flatMap((t) => {
    if (t.incomeAccount === null || t.incomeAccount !== t.outcomeAccount) {
      return [];
    }
    const edited = { ...t };
    if (category !== undefined) {
      edited.tag = [category];
    }
    if (merchant !== undefined) {
      edited.merchant = merchant.id;
      edited.payee = merchant.title;
    }
    return edited;
  });
}
