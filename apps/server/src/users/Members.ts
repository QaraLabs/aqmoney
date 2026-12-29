import { and, asc, eq, or } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as Auth from "../auth/Auth.ts";
import * as Json from "../json/Json.ts";
import * as Database from "../persistence/Database.ts";
import { user as authUsers } from "../persistence/schema/auth.ts";
import { savedPreferences, savedSetups, zenUsers } from "../persistence/schema/users.ts";
import * as Access from "../sync/access.ts";
import * as Documents from "../sync/Documents.ts";
import { Account, User } from "../sync/entities.ts";
import * as Sync from "../sync/Sync.ts";
import { nextUserId } from "./Users.ts";

/** No member of the caller's space has this id. */
export class MemberNotFound extends Schema.TaggedError<MemberNotFound>()("MemberNotFound", {}) {
  override get message(): string {
    return "No member has this id";
  }
}

/** A user of a space, as the members list shows them. */
export interface Member {
  readonly id: number;
  readonly name: string;
  readonly email: string;
  /** The main user, who manages the others. */
  readonly main: boolean;
}

/**
 * What becomes of a removed member's personal accounts: made general, given to the main user, or
 * made general and archived.
 */
export const Disposal = Schema.Literals(["general", "main", "archive"]);
export type Disposal = typeof Disposal.Type;

/**
 * The users who share one space (docs/internals/shared-access.md). Only the main user changes
 * who they are; everyone may list them.
 */
export class Members extends Context.Service<
  Members,
  {
    /** The users of the caller's space, the main user first. */
    readonly list: (
      caller: Access.Caller,
    ) => Effect.Effect<ReadonlyArray<Member>, Database.DatabaseError>;
    /**
     * Signs a new member up with the main user's currency and country, and gives them a user
     * object in the space. Their id is returned.
     */
    readonly add: (
      caller: Access.Caller,
      member: {
        readonly email: string;
        readonly name: string;
        readonly password: Redacted.Redacted<string>;
      },
    ) => Effect.Effect<
      number,
      Access.MainUserOnly | Auth.SignUpRefused | Auth.UserNotFound | Database.DatabaseError
    >;
    /** Gives a member a new password and ends their sessions. */
    readonly setPassword: (
      caller: Access.Caller,
      id: number,
      password: Redacted.Redacted<string>,
    ) => Effect.Effect<
      void,
      | Access.MainUserOnly
      | MemberNotFound
      | Auth.UserNotFound
      | Auth.PasswordRefused
      | Database.DatabaseError
    >;
    /**
     * Removes a member: their personal accounts are disposed of as asked, and their login,
     * sessions and tokens are deleted. Their user object stays, so what they entered still names
     * them.
     */
    readonly remove: (
      caller: Access.Caller,
      id: number,
      accounts: Disposal,
    ) => Effect.Effect<void, Access.MainUserOnly | MemberNotFound | Database.DatabaseError>;
  }
>()("aqmoney/server/users/Members") {}

const decodeUser = Schema.decodeUnknownEffect(User);
const encodeUser = Schema.encodeEffect(User);
const decodeAccount = Schema.decodeUnknownEffect(Account);
const encodeAccount = Schema.encodeEffect(Account);

const make = Effect.gen(function* () {
  const db = yield* Database.Database;
  const auth = yield* Auth.Auth;
  const documents = yield* Documents.Documents;
  const sync = yield* Sync.Sync;

  const list = Effect.fn("Members.list")(function* (caller: Access.Caller) {
    const rows = yield* db
      .select({
        id: zenUsers.id,
        parent: zenUsers.parent,
        name: authUsers.name,
        email: authUsers.email,
      })
      .from(zenUsers)
      .innerJoin(authUsers, eq(authUsers.id, zenUsers.authUserId))
      .where(or(eq(zenUsers.id, caller.space), eq(zenUsers.parent, caller.space)))
      .orderBy(asc(zenUsers.parent), asc(zenUsers.id))
      .pipe(Database.failed("list the members"));
    return rows.map((row): Member => ({
      id: row.id,
      name: row.name,
      email: row.email,
      main: row.parent === null,
    }));
  });

  /** The login behind a member of the space; the main user is no member. */
  const member = Effect.fn("Members.member")(function* (space: number, id: number) {
    const [row] = yield* db
      .select({ authUserId: zenUsers.authUserId, email: authUsers.email })
      .from(zenUsers)
      .innerJoin(authUsers, eq(authUsers.id, zenUsers.authUserId))
      .where(and(eq(zenUsers.id, id), eq(zenUsers.parent, space)))
      .pipe(Database.failed("look a member up"));
    return row ?? (yield* new MemberNotFound());
  });

  const add = Effect.fn("Members.add")(function* (
    caller: Access.Caller,
    input: {
      readonly email: string;
      readonly name: string;
      readonly password: Redacted.Redacted<string>;
    },
  ) {
    const space = yield* Access.mainSpace(caller);
    const [main] = yield* db
      .select({ email: authUsers.email })
      .from(zenUsers)
      .innerJoin(authUsers, eq(authUsers.id, zenUsers.authUserId))
      .where(eq(zenUsers.id, space))
      .pipe(Database.failed("look the main user up"));
    if (main === undefined) {
      return yield* Effect.die(new Error("The caller has no login"));
    }
    const owner = yield* auth.userByEmail(main.email);
    yield* auth.createUser({
      email: input.email,
      name: input.name,
      password: input.password,
      currency: owner.currency,
      countryCode: owner.countryCode ?? undefined,
    });
    const login = yield* auth.userByEmail(input.email);
    const stored = yield* documents.get(space, "user", String(space));
    if (stored === undefined) {
      return yield* Effect.die(new Error("The main user has no user object"));
    }
    const mainUser = yield* decodeUser(Json.parse(stored)).pipe(Effect.orDie);
    const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    return yield* documents
      .transaction(
        Effect.gen(function* () {
          const [row] = yield* db
            .insert(zenUsers)
            .values({ id: nextUserId, authUserId: login.id, parent: space })
            .returning({ id: zenUsers.id })
            .pipe(Database.failed("create a member"));
          if (row === undefined) {
            return yield* Effect.die(new Error("The insert returned no row"));
          }
          // The main user's settings, as a new member's own to change; the currency stays theirs.
          const user = yield* encodeUser({
            ...mainUser,
            id: row.id,
            parent: space,
            login: null,
            email: login.email,
            changed: now,
          }).pipe(Effect.orDie);
          yield* documents.put(space, "user", String(row.id), now, Json.stringify(user));
          return row.id;
        }),
      )
      .pipe(
        // A login without its ZenMoney user would sign in to a space of its own.
        Effect.onError(() => auth.deleteUser(login.id)),
      );
  });

  const setPassword = Effect.fn("Members.setPassword")(function* (
    caller: Access.Caller,
    id: number,
    password: Redacted.Redacted<string>,
  ) {
    const space = yield* Access.mainSpace(caller);
    const { email } = yield* member(space, id);
    // Whoever sets a password can sign in as the member, and must not find their ZenMoney token.
    yield* db
      .delete(savedSetups)
      .where(eq(savedSetups.user, id))
      .pipe(Database.failed("forget a member's saved setup"));
    yield* auth.setPassword(email, password);
  });

  const remove = Effect.fn("Members.remove")(function* (
    caller: Access.Caller,
    id: number,
    accounts: Disposal,
  ) {
    const space = yield* Access.mainSpace(caller);
    const { authUserId } = yield* member(space, id);
    yield* documents.transaction(
      Effect.gen(function* () {
        const rows = yield* documents.ofKinds(space, ["account"]);
        const personal = (yield* Effect.forEach(rows, (row) =>
          decodeAccount(Json.parse(row.data)).pipe(Effect.orDie),
        )).filter((account) => account.role === id);
        const disposed = personal.map((account) => ({
          ...account,
          role: accounts === "main" ? space : null,
          archive: accounts === "archive" ? true : account.archive,
        }));
        if (disposed.length > 0) {
          const encoded = yield* Effect.forEach(disposed, (account) =>
            encodeAccount(account).pipe(Effect.orDie),
          );
          // The server's own write: it re-stamps what is on the accounts for every client.
          yield* sync.push(space, { account: encoded }).pipe(
            Effect.catchTags({
              ValidationError: Effect.die,
              ServerError: Effect.die,
              Conflict: Effect.die,
            }),
          );
        }
        yield* db
          .delete(savedSetups)
          .where(eq(savedSetups.user, id))
          .pipe(Database.failed("forget a member's saved setup"));
        yield* db
          .delete(savedPreferences)
          .where(eq(savedPreferences.user, id))
          .pipe(Database.failed("forget a member's synced settings"));
        yield* db
          .delete(zenUsers)
          .where(eq(zenUsers.id, id))
          .pipe(Database.failed("remove a member"));
      }),
    );
    yield* auth.deleteUser(authUserId);
  });

  return Members.of({ list, add, setPassword, remove });
});

export const layer = Layer.effect(Members, make);
