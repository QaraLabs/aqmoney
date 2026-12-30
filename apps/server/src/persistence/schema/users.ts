import { blob, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

import { user } from "./auth.ts";

/**
 * The ZenMoney user of a better-auth user. ZenMoney's user ids are integers, and the id is the
 * `space` of everything the user owns. The reference has no cascade: deleting the login must not
 * silently orphan finance data. `parent` is the main user of a member (docs/internals/shared-access.md):
 * the member's data is the main user's space.
 */
export const zenUsers = sqliteTable(
  "zen_users",
  {
    id: integer("id").primaryKey(),
    authUserId: text("auth_user_id")
      .notNull()
      .unique()
      .references(() => user.id),
    parent: integer("parent").references((): AnySQLiteColumn => zenUsers.id),
  },
  (table) => [index("zen_users_parent_idx").on(table.parent)],
);

/**
 * What a user chose to keep here so that another device needs no token typed (setup/Setup.ts),
 * sealed: it holds their ZenMoney token. By user, not by space: a member's is not the main user's.
 */
export const savedSetups = sqliteTable("saved_setups", {
  user: integer("user").primaryKey(),
  sealed: blob("sealed", { mode: "buffer" }).notNull(),
});

/** The web app's settings a user syncs between devices, one JSON value per setting. */
export const savedPreferences = sqliteTable(
  "saved_preferences",
  {
    user: integer("user").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
  },
  (table) => [primaryKey({ columns: [table.user, table.key] })],
);
