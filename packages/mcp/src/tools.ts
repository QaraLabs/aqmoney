// The tools by name. What each one publishes (its title, description, input schema and hints) is
// catalog.json, in the order clients list them.
import type * as Json from "@aqmoney/engine/json/Json.ts";
import type * as Documents from "@aqmoney/engine/sync/Documents.ts";
import type * as Sync from "@aqmoney/engine/sync/Sync.ts";
import type { ValidationError } from "@aqmoney/engine/sync/validation.ts";
import type * as Effect from "effect/Effect";

import {
  getAccountBalances,
  getInstrumentRates,
  getUser,
  listAccounts,
  updateUser,
  upsertAccounts,
} from "./accounts.ts";
import type { ToolError } from "./arguments.ts";
import catalog from "./catalog.json" with { type: "json" };
import {
  listCategories,
  searchFinancialInstitutions,
  searchMerchants,
  upsertCategories,
  upsertMerchant,
} from "./categories.ts";
import { deleteObjects } from "./delete.ts";
import {
  getGoalProgress,
  listFinancialContextItems,
  upsertFinancialContextItems,
} from "./goals.ts";
import type { Call } from "./Ledger.ts";
import { getMonthlyReport, upsertMonthlyReportBudgets } from "./report.ts";
import { listScheduledTransactions, upsertScheduledTransactions } from "./scheduled.ts";
import { getTransactionReceipts, listTransactions, upsertTransactions } from "./transactions.ts";

/**
 * Runs a tool on its arguments. The result is plain JSON, except that an amount is a bigint
 * (money/Money.ts).
 */
export type Run = (
  call: Call,
  args: unknown,
  compact: boolean,
) => Effect.Effect<
  object,
  ToolError | ValidationError | Sync.ServerError | Sync.Conflict | Documents.KeepFailed
>;

export const runs = new Map<string, Run>(
  Object.entries({
    get_user: getUser,
    update_user: updateUser,
    list_accounts: listAccounts,
    get_account_balances: getAccountBalances,
    list_categories: listCategories,
    list_transactions: listTransactions,
    upsert_transactions: upsertTransactions,
    upsert_accounts: upsertAccounts,
    upsert_categories: upsertCategories,
    upsert_merchant: upsertMerchant,
    search_merchants: searchMerchants,
    search_financial_institutions: searchFinancialInstitutions,
    list_scheduled_transactions: listScheduledTransactions,
    upsert_scheduled_transactions: upsertScheduledTransactions,
    get_monthly_report: getMonthlyReport,
    upsert_monthly_report_budgets: upsertMonthlyReportBudgets,
    get_instrument_rates: getInstrumentRates,
    get_transaction_receipts: getTransactionReceipts,
    list_financial_context_items: listFinancialContextItems,
    upsert_financial_context_items: upsertFinancialContextItems,
    get_goal_progress: getGoalProgress,
    delete: deleteObjects,
  }),
);

/** What a tool publishes about itself. */
export interface Published {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly annotations: {
    readonly readOnlyHint: boolean;
    readonly destructiveHint: boolean;
    readonly openWorldHint: boolean;
  };
  /** The JSON Schema of the arguments. */
  readonly inputSchema: Json.Members;
}

export const published: ReadonlyArray<Published> = catalog;
