import { type AnySQLiteColumn, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { user } from "./auth.ts";

/**
 * The ZenMoney user of a better-auth user. ZenMoney's user ids are integers, and the id is the
 * `space` of everything the user owns. The reference has no cascade: deleting the login must not
 * silently orphan finance data. `parent` is the main user of a member (docs/internals/shared-access.md):
 * the member's data is the main user's space.
 */
export const zenUsers = sqliteTable("zen_users", {
  id: integer("id").primaryKey(),
  authUserId: text("auth_user_id")
    .notNull()
    .unique()
    .references(() => user.id),
  parent: integer("parent").references((): AnySQLiteColumn => zenUsers.id),
});
