import { createHash } from "node:crypto";

import type { Change, Row } from "@aqmoney/engine/sync/Documents.ts";
import { hash as fingerprint } from "@aqmoney/engine/zenmoney/Links.ts";
import { eq } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as Auth from "../auth/Auth.ts";
import * as Database from "../persistence/Database.ts";
import { deletions, objects } from "../persistence/schema/documents.ts";
import { mcpContextItems, mcpSchedules } from "../persistence/schema/mcp.ts";
import { zenUsers } from "../persistence/schema/users.ts";
import { zenmoneyLinks, zenmoneySynced } from "../persistence/schema/zenmoney.ts";
import * as Setup from "../setup/Setup.ts";
import * as Links from "../zenmoney/Links.ts";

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

/** Several people use the account. Its main user removes the others before it is moved. */
export class SharedAccount extends Schema.TaggedError<SharedAccount>()("SharedAccount", {}) {
  override get message(): string {
    return "The account is shared";
  }
}

/** The account is not the one that was read: a device or an assistant wrote to it since. */
export class Changed extends Schema.TaggedError<Changed>()("Changed", {}) {
  override get message(): string {
    return "The account changed since it was read";
  }
}

/** Everything this server keeps of an account, for the app to seal. */
export interface Moved {
  /** The number its documents know the owner by. */
  readonly member: number;
  /** The documents and tombstones, as the first entry of the new account. */
  readonly change: Change;
  /** The synced settings, each value the app's own JSON text. */
  readonly settings: Readonly<Record<string, string>>;
  readonly setup: Setup.SavedSetup | null;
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

const make = Effect.gen(function* () {
  const db = yield* Database.Database;
  const auth = yield* Auth.Auth;
  const setups = yield* Setup.Setup;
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
    const user = yield* auth.verify(email, password);
    if (user === undefined) {
      return yield* new WrongCredentials();
    }
    strikes.delete(key);
    const users = yield* db.select().from(zenUsers).pipe(failed("look a user up"));
    const own = users.find(({ authUserId }) => authUserId === user.id);
    // Someone who never signed in to the app has no account, only a login.
    if (
      own !== undefined &&
      (own.parent !== null || users.some(({ parent }) => parent === own.id))
    ) {
      return yield* new SharedAccount();
    }
    return { login: user.id, space: own?.id };
  });

  const readSpace = Effect.fn("Move.readSpace")(
    function* (space: number) {
      const [documents, tombstones, items, schedules, links, synced] = [
        yield* db.select().from(objects).where(eq(objects.space, space)),
        yield* db.select().from(deletions).where(eq(deletions.space, space)).orderBy(deletions.seq),
        yield* db.select().from(mcpContextItems).where(eq(mcpContextItems.space, space)),
        yield* db.select().from(mcpSchedules).where(eq(mcpSchedules.space, space)),
        yield* db.select().from(zenmoneyLinks).where(eq(zenmoneyLinks.space, space)),
        yield* db.select().from(zenmoneySynced).where(eq(zenmoneySynced.space, space)),
      ];
      const held = new Map(documents.map(({ data, id, kind }) => [`${kind}\0${id}`, data]));
      const put: Array<readonly [string, string, Row]> = [
        ...documents.map(({ data, id, kind }) => [kind, id, decode(data)] as const),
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
          const inStep = document !== undefined && Links.hash(document) === hash;
          return [
            "zenmoneySynced",
            `${kind}\0${id}`,
            { kind, id, hash: inStep ? fingerprint(decode(document)) : hash },
          ] as const;
        }),
      ];
      const settings = yield* setups.preferences(space);
      const account = {
        member: space,
        change: {
          put,
          remove: [],
          tombstones: tombstones.map(({ id, object, stamp }) => ({ object, id, stamp })),
        },
        settings: Object.fromEntries(settings.map(({ key, value }) => [key, value])),
        setup: yield* setups.get(space),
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
      const { space } = yield* owner(email, password);
      return space === undefined ? yield* new WrongCredentials() : yield* readSpace(space);
    }),

    remove: Effect.fn("Move.remove")(function* (email, password, state) {
      const { login, space } = yield* owner(email, password);
      if (space !== undefined) {
        yield* db
          .transaction(() =>
            Effect.gen(function* () {
              const now = yield* readSpace(space);
              if (now.state !== state) {
                return yield* new Changed();
              }
              yield* db.delete(objects).where(eq(objects.space, space));
              yield* db.delete(deletions).where(eq(deletions.space, space));
              yield* db.delete(mcpContextItems).where(eq(mcpContextItems.space, space));
              yield* db.delete(mcpSchedules).where(eq(mcpSchedules.space, space));
              yield* db.delete(zenmoneyLinks).where(eq(zenmoneyLinks.space, space));
              yield* db.delete(zenmoneySynced).where(eq(zenmoneySynced.space, space));
              yield* setups.forget(space);
              yield* db.delete(zenUsers).where(eq(zenUsers.id, space));
            }),
          )
          .pipe(
            Effect.catchTags({
              EffectDrizzleQueryError: (cause) => Effect.fail(deletion(cause)),
              SqlError: (cause) => Effect.fail(deletion(cause)),
            }),
          );
      }
      yield* auth.deleteUser(login);
    }),
  });
});

export const layer = Layer.effect(Move, make);
