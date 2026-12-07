// The tools by name. What each one publishes (its description, input schema and hints) is
// catalog.json, in the order clients list them: ZenMoney's tool names and argument shapes.
import type * as Effect from "effect/Effect";

import type { DatabaseError } from "../persistence/Database.ts";
import type * as Sync from "../sync/Sync.ts";
import type { ValidationError } from "../sync/validation.ts";
import {
  getAccountBalances,
  getInstrumentRates,
  getUser,
  listAccounts,
  upsertAccounts,
} from "./accounts.ts";
import type { ToolError } from "./arguments.ts";
import catalog from "./catalog.json" with { type: "json" };
import {
  createMerchant,
  listCategories,
  searchFinancialInstitutions,
  searchHelp,
  searchMerchants,
  upsertCategories,
} from "./categories.ts";
import {
  deleteFinancialContextItems,
  getGoalProgress,
  listFinancialContextItems,
  upsertFinancialContextItems,
} from "./goals.ts";
import type { Call } from "./Ledger.ts";
import { getMonthlyReport, upsertMonthlyReportBudgets } from "./report.ts";
import {
  deleteScheduledTransactions,
  listScheduledTransactions,
  upsertScheduledTransactions,
} from "./scheduled.ts";
import {
  deleteTransactions,
  getTransactionReceipts,
  listTransactions,
  upsertTransactions,
} from "./transactions.ts";

/**
 * Runs a tool on its arguments. The result is plain JSON, except that an amount is a bigint
 * (money/Money.ts).
 */
export type Run = (
  call: Call,
  args: unknown,
) => Effect.Effect<
  object,
  ToolError | ValidationError | Sync.ServerError | Sync.Conflict | DatabaseError
>;

export const runs: Readonly<Record<string, Run>> = {
  get_user: getUser,
  list_accounts: listAccounts,
  get_account_balances: getAccountBalances,
  list_categories: listCategories,
  list_transactions: listTransactions,
  upsert_transactions: upsertTransactions,
  delete_transactions: deleteTransactions,
  upsert_accounts: upsertAccounts,
  upsert_categories: upsertCategories,
  create_merchant: createMerchant,
  search_merchants: searchMerchants,
  search_financial_institutions: searchFinancialInstitutions,
  list_scheduled_transactions: listScheduledTransactions,
  upsert_scheduled_transactions: upsertScheduledTransactions,
  delete_scheduled_transactions: deleteScheduledTransactions,
  get_monthly_report: getMonthlyReport,
  upsert_monthly_report_budgets: upsertMonthlyReportBudgets,
  get_instrument_rates: getInstrumentRates,
  search_help: searchHelp,
  get_transaction_receipts: getTransactionReceipts,
  list_financial_context_items: listFinancialContextItems,
  upsert_financial_context_items: upsertFinancialContextItems,
  delete_financial_context_items: deleteFinancialContextItems,
  get_goal_progress: getGoalProgress,
};

/** What a tool publishes about itself. */
export interface Published {
  readonly name: string;
  readonly description: string;
  readonly annotations: {
    readonly readOnlyHint: boolean;
    readonly destructiveHint: boolean;
    readonly openWorldHint: boolean;
  };
  /** The JSON Schema of the arguments. */
  readonly inputSchema: { readonly [key: string]: unknown };
}

export const published: ReadonlyArray<Published> = catalog;
