// Accounts as this server knows them: sealed entries whose content only their readers' devices can open
// (docs/internals/encryption.md). Nothing here is an email, a name, a password or an amount.
import {
  blob,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const vaults = sqliteTable("vaults", {
  /** Made up by the device that made the account. */
  id: text("id").primaryKey(),
  /** Goes up when the account gets a new key. */
  epoch: integer("epoch").notNull(),
  /** The number of the last entry; 0 for none. */
  head: integer("head").notNull(),
  /** The bytes its entries take. */
  size: integer("size").notNull(),
});

/**
 * Who may open a vault: one login a person, whose id and secret are derived from their account key. The owner invites
 * someone by making a login for them, which their app then gives a key of its own.
 */
export const logins = sqliteTable(
  "logins",
  {
    id: text("id").primaryKey(),
    vault: text("vault")
      .notNull()
      .references(() => vaults.id, { onDelete: "cascade" }),
    /** The number the vault's documents know this person by. It outlives their key. */
    member: integer("member").notNull(),
    /** The one who made the account. The others were invited. */
    owner: integer("owner", { mode: "boolean" }).notNull(),
    /** SHA-256 of the bearer secret. */
    secret: blob("secret", { mode: "buffer" }).notNull(),
    /** The vault's key, sealed for this login. */
    keyring: blob("keyring", { mode: "buffer" }).notNull(),
    /** A newer key the owner left for them, sealed so that they can open it; null once they took it. */
    handover: blob("handover", { mode: "buffer" }),
  },
  (table) => [uniqueIndex("logins_member_uidx").on(table.vault, table.member)],
);

/** One sealed entry, in parts a row can hold. */
export const entries = sqliteTable(
  "entries",
  {
    vault: text("vault")
      .notNull()
      .references(() => vaults.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    part: integer("part").notNull(),
    epoch: integer("epoch").notNull(),
    /** A full copy, which took the place of every entry before it. */
    copy: integer("copy", { mode: "boolean" }).notNull(),
    /** The digest of the chain before it, as its device gave it. */
    prev: text("prev").notNull(),
    data: blob("data", { mode: "buffer" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.vault, table.seq, table.part] })],
);

/** The account key of a login, sealed by a secret that a passkey of theirs makes: a way in on a device without the key. */
export const passkeys = sqliteTable(
  "passkeys",
  {
    /** Derived from the passkey's secret, as a login's is from the account key. */
    id: text("id").primaryKey(),
    login: text("login")
      .notNull()
      .references(() => logins.id, { onDelete: "cascade" }),
    /** SHA-256 of the bearer secret. */
    secret: blob("secret", { mode: "buffer" }).notNull(),
    /** The account key, sealed. */
    key: blob("key", { mode: "buffer" }).notNull(),
    /** What the person tells it from their others by, sealed by the account key. */
    about: blob("about", { mode: "buffer" }).notNull(),
  },
  (table) => [index("passkeys_login_idx").on(table.login)],
);

/** What a person keeps for their other devices beside the account, sealed: the app's settings, a ZenMoney token. */
export const records = sqliteTable(
  "records",
  {
    login: text("login")
      .notNull()
      .references(() => logins.id, { onDelete: "cascade", onUpdate: "cascade" }),
    name: text("name").notNull(),
    /** Goes up with each write, so that two devices do not undo each other. */
    version: integer("version").notNull(),
    data: blob("data", { mode: "buffer" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.login, table.name] })],
);
