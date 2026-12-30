// The entity document store behind the diff protocol.
import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

/**
 * One JSON document per (space, kind, id). `space` is the ZenMoney id of the user who owns the
 * data, 0 for the shared dictionaries (instrument, country, company). `changed` is the server time
 * of the last modification, the same number the document carries; the diff cursor filters on it.
 */
export const objects = sqliteTable(
  "objects",
  {
    space: integer("space").notNull(),
    kind: text("kind").notNull(),
    id: text("id").notNull(),
    changed: integer("changed").notNull(),
    data: text("data").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.space, table.kind, table.id] }),
    index("objects_changed_idx").on(table.space, table.changed),
    // An account's transactions, for its balance and for the cascades of its deletion.
    // Non-transfers have incomeAccount = outcomeAccount, so the second index stores only transfers
    // where the two sides differ, avoiding duplicate index writes and storage for ~90% of rows.
    index("objects_income_account_idx")
      .on(table.space, sql`(data->>'$.incomeAccount')`)
      .where(sql`kind = 'transaction'`),
    index("objects_outcome_account_idx")
      .on(table.space, sql`(data->>'$.outcomeAccount')`)
      .where(
        sql`kind = 'transaction' AND data->>'$.outcomeAccount' IS NOT NULL AND data->>'$.outcomeAccount' IS NOT data->>'$.incomeAccount'`,
      ),
    // A payee's transactions, for the category the user gave them before (suggest/Suggest.ts).
    // Empty/null payees and originalPayee duplicates of payee are omitted to cut index writes.
    index("objects_payee_idx")
      .on(table.space, sql`(data->>'$.payee')`)
      .where(sql`kind = 'transaction' AND data->>'$.payee' IS NOT NULL AND data->>'$.payee' != ''`),
    index("objects_original_payee_idx")
      .on(table.space, sql`(data->>'$.originalPayee')`)
      .where(
        sql`kind = 'transaction' AND data->>'$.originalPayee' IS NOT NULL AND data->>'$.originalPayee' != '' AND data->>'$.originalPayee' IS NOT data->>'$.payee'`,
      ),
  ],
);

/** Tombstones of deleted objects. `seq` keeps the order they are reported in. */
export const deletions = sqliteTable(
  "deletions",
  {
    seq: integer("seq").primaryKey(),
    space: integer("space").notNull(),
    object: text("object").notNull(),
    id: text("id").notNull(),
    stamp: integer("stamp").notNull(),
  },
  (table) => [
    unique("deletions_object_unique").on(table.space, table.object, table.id),
    index("deletions_stamp_idx").on(table.space, table.stamp),
  ],
);
