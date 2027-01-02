import { createHash } from "node:crypto";

import type { Change, Row } from "@aqmoney/engine/sync/Documents.ts";
import { hash as fingerprint } from "@aqmoney/engine/zenmoney/Links.ts";
import { eq, inArray } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as Auth from "../auth/Auth.ts";
import * as Database from "../persistence/Database.ts";
import { user as authUser } from "../persistence/schema/auth.ts";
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
    if (own !== undefined && own.parent !== null) {
      return yield* new SharedAccount();
    }
    // Those it is shared with stay its people in the new account, where its owner gives them keys.
    const members = users.filter(({ parent }) => own !== undefined && parent === own.id);
    // Someone who never signed in to the app has no account, only a login.
    return { login: user.id, space: own?.id, members };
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
        members: members.length,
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
                yield* setups.forget(id);
                yield* db.delete(zenUsers).where(eq(zenUsers.id, id));
              }
            }
            // their sessions, passwords and tokens go with the rows
            yield* db.delete(authUser).where(inArray(authUser.id, authIds));
          }),
        )
        .pipe(
          Effect.catchTags({
            EffectDrizzleQueryError: (cause) => Effect.fail(deletion(cause)),
            SqlError: (cause) => Effect.fail(deletion(cause)),
          }),
        );
      yield* auth.forgetUsers(authIds);
    }),
  });
});

export const layer = Layer.effect(Move, make);
