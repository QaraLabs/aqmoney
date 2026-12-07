import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { user } from "./auth.ts";

/**
 * The ZenMoney user of a better-auth user. ZenMoney's user ids are integers, and the id is the
 * `space` of everything the user owns. The reference has no cascade: deleting the login must not
 * silently orphan finance data.
 */
export const zenUsers = sqliteTable("zen_users", {
  id: integer("id").primaryKey(),
  authUserId: text("auth_user_id")
    .notNull()
    .unique()
    .references(() => user.id),
});
