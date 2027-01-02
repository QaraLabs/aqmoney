import { createDecipheriv, createHash, hkdfSync, scrypt, timingSafeEqual } from "node:crypto";

import type { Change, Row } from "@aqmoney/engine/sync/Documents.ts";
import { hash as fingerprint } from "@aqmoney/engine/zenmoney/Links.ts";
import { and, eq, inArray } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import * as Database from "../persistence/Database.ts";
import {
  account as passwords,
  deletions,
  mcpContextItems,
  mcpSchedules,
  objects,
  savedPreferences,
  savedSetups,
  user as authUser,
  zenmoneyLinks,
  zenmoneySynced,
  zenUsers,
} from "../persistence/schema/old.ts";

/** No account with that email, or another password: the two are not told apart. */
export class WrongCredentials extends Schema.TaggedError<WrongCredentials>()(
  "WrongCredentials",
  {},
) {
  override get message(): string {
    return "Wrong email or password";
  }
}

/** Too many wrong passwords for one account. */
export class TooManyAttempts extends Schema.TaggedError<TooManyAttempts>()("TooManyAttempts", {}) {
  override get message(): string {
    return "Too many failed sign-ins";
  }
}

/** The account is another person's, who shares it with this one: its main user moves it. */
export class SharedAccount extends Schema.TaggedError<SharedAccount>()("SharedAccount", {}) {
  override get message(): string {
    return "The account belongs to its main user";
  }
}

/** The account is not the one that was read: a device or an assistant wrote to it since. */
export class Changed extends Schema.TaggedError<Changed>()("Changed", {}) {
  override get message(): string {
    return "The account changed since it was read";
  }
}

/** Where the app had the person's data, and the ZenMoney token it needed there. */
const SavedSetup = Schema.Struct({
  backend: Schema.Literals(["zenmoney", "aqmoney"]),
  zenmoneyToken: Schema.NonEmptyString,
});

/** Everything this server keeps of an account, for the app to seal. */
export interface Moved {
  /** The number its documents know the owner by. */
  readonly member: number;
  /** How many people it is shared with: their logins, and the settings and tokens this server keeps for them, go too. */
  readonly members: number;
  /** The documents and tombstones, as the first entry of the new account. */
  readonly change: Change;
  /** The synced settings, each value the app's own JSON text. */
  readonly settings: Readonly<Record<string, string>>;
  readonly setup: typeof SavedSetup.Type | null;
  /** A digest of the rest: what `remove` may delete. */
  readonly state: string;
}

type Refusal = WrongCredentials | TooManyAttempts | SharedAccount | Database.DatabaseError;

/**
 * Accounts made with an email and a password, which this server could read. The app takes one out
 * whole, seals it into an account of its own and then has it deleted here. Nothing else serves
 * these accounts, and the service goes once none is left.
 */
export class Move extends Context.Service<
  Move,
  {
    readonly read: (
      email: string,
      password: Redacted.Redacted<string>,
    ) => Effect.Effect<Moved, Refusal>;
    /** Deletes the account with everything that was ever kept about it, if it is still as it was read. */
    readonly remove: (
      email: string,
      password: Redacted.Redacted<string>,
      state: string,
    ) => Effect.Effect<void, Refusal | Changed>;
  }
>()("aqmoney/server/move/Move") {}

const maxFailures = 5;
const failureWindow = 15 * 60 * 1000;
/** Emails remembered at a time: anyone can make them up. */
const maxStrikes = 4096;

const { failed } = Database;
const deletion = (cause: unknown) =>
  new Database.DatabaseError({ operation: "delete a moved account", cause });

const Document = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown));
// The server wrote these itself.
const decode = Schema.decodeUnknownSync(Document);
const decodeSetup = Schema.decodeUnknownOption(Schema.fromJsonString(SavedSetup));

/** A hash that no password has, to spend the same time on an email nobody has here. */
const nobody = `${"0".repeat(32)}:${"0".repeat(128)}`;

/** Whether `password` is the one better-auth made `hash` of: a salt and scrypt's 64 bytes, both as hex text. */
const isPassword = (hash: string, password: string) =>
  Effect.callback<boolean>((resume) => {
    const [salt = "", key = ""] = hash.split(":");
    const expected = Buffer.from(key, "hex");
    const cost = { N: 16_384, r: 16, p: 1, maxmem: 64 << 20 };
    scrypt(password.normalize("NFKC"), salt, 64, cost, (error, made) =>
      resume(
        error === null
          ? Effect.succeed(made.length === expected.length && timingSafeEqual(made, expected))
          : Effect.die(error),
      ),
    );
  });

/** How the old sync with ZenMoney marked a document both sides had: without what each side counts for itself. */
function oldFingerprint(data: string): string {
  const row: unknown = JSON.parse(data, (_key, value: unknown, { source }) => {
    if (typeof value === "number") {
      // as it was written: 1.50 is not 1.5
      return JSON.rawJSON(source ?? String(value));
    }
    return typeof value === "string" ? value.toWellFormed() : value;
  });
  const kept = Object.entries(row ?? {}).filter(
    ([name]) => !["changed", "balance", "user"].includes(name),
  );
  return createHash("sha256").update(JSON.stringify(kept)).digest("hex");
}

const nonceSize = 12;
const tagSize = 16;

/** A saved setup, sealed by AES-256-GCM for its person alone; null when `secret` is not the one it was sealed by. */
function openSetup(secret: string, sealed: Uint8Array, person: number): Moved["setup"] {
  try {
    const key = Buffer.from(hkdfSync("sha256", secret, "", "aqmoney/saved-setup", 32));
    const bytes = Buffer.from(sealed);
    const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, nonceSize));
    decipher.setAAD(Buffer.from(`saved_setups/sealed/${person}`));
    decipher.setAuthTag(bytes.subarray(-tagSize));
    const text = Buffer.concat([
      decipher.update(bytes.subarray(nonceSize, -tagSize)),
      decipher.final(),
    ]).toString("utf8");
    return Option.getOrNull(decodeSetup(text));
  } catch {
    return null;
  }
}

const make = Effect.gen(function* () {
  const db = yield* Database.Database;
  const { oldSecret } = yield* ServerConfig.ServerConfig;
  /** Wrong passwords by email: how many, and when they are forgotten. */
  const strikes = new Map<string, { count: number; until: number }>();

  /** The account's number, for its main user's email and password. */
  const owner = Effect.fnUntraced(function* (email: string, password: Redacted.Redacted<string>) {
    const key = email.trim().toLowerCase();
    const now = yield* Clock.currentTimeMillis;
    for (const [other, { until }] of strikes) {
      if (now >= until) {
        strikes.delete(other);
      }
    }
    const strike = strikes.get(key) ?? { count: 0, until: now + failureWindow };
    if (strike.count >= maxFailures) {
      return yield* new TooManyAttempts();
    }
    // Counted before the password is checked, so guesses sent at once cannot all get through.
    strike.count += 1;
    const [oldest] = strikes.keys();
    if (oldest !== undefined && strikes.size >= maxStrikes && !strikes.has(key)) {
      strikes.delete(oldest);
    }
    strikes.set(key, strike);
    const [login] = yield* db
      .select({ id: authUser.id, hash: passwords.password })
      .from(authUser)
      .innerJoin(passwords, eq(passwords.userId, authUser.id))
      .where(and(eq(authUser.email, key), eq(passwords.providerId, "credential")))
      .pipe(failed("look a login up"));
    const right = yield* isPassword(login?.hash ?? nobody, Redacted.value(password));
    if (login === undefined || !right) {
      return yield* new WrongCredentials();
    }
    strikes.delete(key);
    const users = yield* db.select().from(zenUsers).pipe(failed("look a user up"));
    const own = users.find(({ authUserId }) => authUserId === login.id);
    if (own !== undefined && own.parent !== null) {
      return yield* new SharedAccount();
    }
    // Those it is shared with stay its people in the new account, where its owner gives them keys.
    const members = users.filter(({ parent }) => own !== undefined && parent === own.id);
    // Someone who never signed in to the app has no account, only a login.
    return { login: login.id, space: own?.id, members };
  });

  const readSpace = Effect.fn("Move.readSpace")(
    function* (space: number, members: ReadonlyArray<{ readonly id: number }>) {
      const people = new Set([space, ...members.map(({ id }) => id)]);
      const [documents, tombstones, items, schedules, links, synced] = [
        yield* db.select().from(objects).where(eq(objects.space, space)),
        yield* db.select().from(deletions).where(eq(deletions.space, space)).orderBy(deletions.seq),
        yield* db.select().from(mcpContextItems).where(eq(mcpContextItems.space, space)),
        yield* db.select().from(mcpSchedules).where(eq(mcpSchedules.space, space)),
        yield* db.select().from(zenmoneyLinks).where(eq(zenmoneyLinks.space, space)),
        yield* db.select().from(zenmoneySynced).where(eq(zenmoneySynced.space, space)),
      ];
      const settings = yield* db
        .select({ key: savedPreferences.key, value: savedPreferences.value })
        .from(savedPreferences)
        .where(eq(savedPreferences.user, space));
      const [setup] = yield* db.select().from(savedSetups).where(eq(savedSetups.user, space));
      const held = new Map(documents.map(({ data, id, kind }) => [`${kind}\0${id}`, data]));
      const put: Array<readonly [string, string, Row]> = [
        ...documents.map(({ data, id, kind }) => {
          const row = decode(data);
          // Someone who was removed here left only their document, which the new account marks.
          const left = kind === "user" && !people.has(Number(row["id"]));
          return [kind, id, left ? { ...row, removed: true } : row] as const;
        }),
        ...items.map(
          ({ id, space: _space, ...item }) => ["contextItem", id, { id, ...item }] as const,
        ),
        ...schedules.map(({ id }) => ["schedule", id, { id }] as const),
        ...links.map(
          ({ cursor, zenmoneyUser }) => ["zenmoneyLink", "link", { cursor, zenmoneyUser }] as const,
        ),
        // The app fingerprints a document its own way. One that is in step here is in step there.
        ...synced.map(({ hash, id, kind }) => {
          const document = held.get(`${kind}\0${id}`);
          const inStep = document !== undefined && oldFingerprint(document) === hash;
          return [
            "zenmoneySynced",
            `${kind}\0${id}`,
            { kind, id, hash: inStep ? fingerprint(decode(document)) : hash },
          ] as const;
        }),
      ];
      const account = {
        member: space,
        members: members.length,
        change: {
          put,
          remove: [],
          tombstones: tombstones.map(({ id, object, stamp }) => ({ object, id, stamp })),
        },
        settings: Object.fromEntries(settings.map(({ key, value }) => [key, value])),
        setup:
          setup === undefined || Option.isNone(oldSecret)
            ? null
            : openSetup(Redacted.value(oldSecret.value), setup.sealed, space),
      };
      const state = createHash("sha256").update(JSON.stringify(account)).digest("base64url");
      return { ...account, state } satisfies Moved;
    },
    Effect.catchTag("EffectDrizzleQueryError", (cause) =>
      Effect.fail(new Database.DatabaseError({ operation: "read an account to move", cause })),
    ),
  );

  return Move.of({
    read: Effect.fn("Move.read")(function* (email, password) {
      const { members, space } = yield* owner(email, password);
      return space === undefined ? yield* new WrongCredentials() : yield* readSpace(space, members);
    }),

    remove: Effect.fn("Move.remove")(function* (email, password, state) {
      const { login, members, space } = yield* owner(email, password);
      const authIds = [...members.map(({ authUserId }) => authUserId), login];
      // All of it or nothing: what is left of an account could not be found again.
      yield* db
        .transaction(() =>
          Effect.gen(function* () {
            if (space !== undefined) {
              const now = yield* readSpace(space, members);
              if (now.state !== state) {
                return yield* new Changed();
              }
              yield* db.delete(objects).where(eq(objects.space, space));
              yield* db.delete(deletions).where(eq(deletions.space, space));
              yield* db.delete(mcpContextItems).where(eq(mcpContextItems.space, space));
              yield* db.delete(mcpSchedules).where(eq(mcpSchedules.space, space));
              yield* db.delete(zenmoneyLinks).where(eq(zenmoneyLinks.space, space));
              yield* db.delete(zenmoneySynced).where(eq(zenmoneySynced.space, space));
              // the members first: their rows name the main user's
              for (const id of [...members.map((member) => member.id), space]) {
                yield* db.delete(savedSetups).where(eq(savedSetups.user, id));
                yield* db.delete(savedPreferences).where(eq(savedPreferences.user, id));
                yield* db.delete(zenUsers).where(eq(zenUsers.id, id));
              }
            }
            // the passwords go with the rows
            yield* db.delete(authUser).where(inArray(authUser.id, authIds));
          }),
        )
        .pipe(
          Effect.catchTags({
            EffectDrizzleQueryError: (cause) => Effect.fail(deletion(cause)),
            SqlError: (cause) => Effect.fail(deletion(cause)),
          }),
        );
    }),
  });
});

export const layer = Layer.effect(Move, make);
