// What bank sync keeps (src/banks). Nothing here is readable without AQMONEY_BANKS_KEY.
import { blob, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * A user's connection to a bank: a ZenPlugins plugin, the settings the user gave it (their bank
 * login and password) and the plugin's own data (sessions, device ids, cookies). Both are sealed
 * (banks/seal.ts), each to its row and column.
 */
export const bankConnections = sqliteTable(
  "bank_connections",
  {
    id: text("id").primaryKey(),
    space: integer("space").notNull(),
    plugin: text("plugin").notNull(),
    preferences: blob("preferences", { mode: "buffer" }).notNull(),
    data: blob("data", { mode: "buffer" }).notNull(),
    /** The start of the last successful sync, unix seconds. */
    lastSync: integer("last_sync"),
    /** Synced daily by the server, until the bank needs its user. */
    auto: integer("auto", { mode: "boolean" }).notNull().default(false),
    created: integer("created").notNull(),
  },
  (table) => [index("bank_connections_space").on(table.space)],
);
