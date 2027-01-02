// Accounts made with an email and a password, which this server could read. Nothing writes here any more: move/ hands
// such an account to its owner's app and deletes it. The tables go once no account is left in them.
import { sql } from "drizzle-orm";
import {
  blob,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

/** A login. Its `account` has the password. */
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).default(false).notNull(),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).default(now).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).default(now).notNull(),
  currency: text("currency").default("USD").notNull(),
  countryCode: text("country_code"),
});

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    /** As better-auth wrote it; see `isPassword` in move/Move.ts. */
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).default(now).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

/**
 * The number a login's documents know it by, which is the `space` of everything it owns. `parent` is the one who shares
 * an account with it: its documents are in theirs.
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

/** One JSON document each: transactions, accounts, categories and the rest. */
export const objects = sqliteTable(
  "objects",
  {
    space: integer("space").notNull(),
    kind: text("kind").notNull(),
    id: text("id").notNull(),
    changed: integer("changed").notNull(),
    data: text("data").notNull(),
  },
  (table) => [primaryKey({ columns: [table.space, table.kind, table.id] })],
);

/** What was deleted, in order. */
export const deletions = sqliteTable(
  "deletions",
  {
    seq: integer("seq").primaryKey(),
    space: integer("space").notNull(),
    object: text("object").notNull(),
    id: text("id").notNull(),
    stamp: integer("stamp").notNull(),
  },
  (table) => [unique("deletions_object_unique").on(table.space, table.object, table.id)],
);

/** What an assistant wrote down of its talks with the reader, and their goals: `data` is JSON. */
export const mcpContextItems = sqliteTable(
  "mcp_context_items",
  {
    space: integer("space").notNull(),
    id: text("id").notNull(),
    type: text("type", { enum: ["record", "goal"] }).notNull(),
    data: text("data").notNull(),
    created: integer("created").notNull(),
    changed: integer("changed").notNull(),
    deleted: integer("deleted", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.space, table.id] })],
);

/** The plans an assistant made, which get their payments as time passes. */
export const mcpSchedules = sqliteTable(
  "mcp_schedules",
  {
    space: integer("space").notNull(),
    id: text("id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.space, table.id] })],
);

/** The ZenMoney account it syncs with. */
export const zenmoneyLinks = sqliteTable("zenmoney_links", {
  space: integer("space").primaryKey(),
  cursor: integer("cursor").notNull(),
  zenmoneyUser: integer("zenmoney_user").notNull(),
});

/** A hash of each document as both sides last had it. */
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

/** The ZenMoney token a person kept for their other devices, sealed under the server's own secret. */
export const savedSetups = sqliteTable("saved_setups", {
  user: integer("user").primaryKey(),
  sealed: blob("sealed", { mode: "buffer" }).notNull(),
});

/** Their synced settings, one JSON value each. */
export const savedPreferences = sqliteTable(
  "saved_preferences",
  {
    user: integer("user").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
  },
  (table) => [primaryKey({ columns: [table.user, table.key] })],
);
