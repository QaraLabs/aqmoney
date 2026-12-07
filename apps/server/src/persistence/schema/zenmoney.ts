// What the two-way sync with ZenMoney remembers per user (zenmoney/Links.ts). The ZenMoney token
// is not here: it is never stored.
import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** The ZenMoney account a user's data was imported from. */
export const zenmoneyLinks = sqliteTable("zenmoney_links", {
  space: integer("space").primaryKey(),
  /** ZenMoney's `serverTimestamp` of the last pull. */
  cursor: integer("cursor").notNull(),
  /** The user's id in ZenMoney. */
  zenmoneyUser: integer("zenmoney_user").notNull(),
});

/**
 * One row per object both sides hold: a hash of our document as of the last sync. A document
 * whose hash differs now was changed here since.
 */
export const zenmoneySynced = sqliteTable(
  "zenmoney_synced",
  {
    space: integer("space").notNull(),
    kind: text("kind").notNull(),
    id: text("id").notNull(),
    hash: text("hash").notNull(),
  },
  (table) => [primaryKey({ columns: [table.space, table.kind, table.id] })],
);
