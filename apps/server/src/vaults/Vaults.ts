import { and, asc, eq, gt, lt, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as Database from "../persistence/Database.ts";
import { entries, logins, records, vaults } from "../persistence/schema/vaults.ts";

/** Another login or vault has this id. The ids are random, so it is a request sent twice. */
export class Taken extends Schema.TaggedError<Taken>()("Taken", {}) {
  override get message(): string {
    return "The id is taken";
  }
}

/**
 * Another device was first: the vault's head or key, or a record's version, is not the one the
 * change was made on. The caller reads again and retries.
 */
export class Behind extends Schema.TaggedError<Behind>()("Behind", {}) {
  override get message(): string {
    return "The change was made on an older state";
  }
}

/** The vault would grow past what this server keeps for one account. */
export class VaultFull extends Schema.TaggedError<VaultFull>()("VaultFull", {}) {
  override get message(): string {
    return "The account is over the size limit";
  }
}

/** The login was deleted or got a new key while its request was on the way. */
export class LoginGone extends Schema.TaggedError<LoginGone>()("LoginGone", {}) {
  override get message(): string {
    return "The login is gone";
  }
}

/** Only the one who made the account may do this. */
export class OwnerOnly extends Schema.TaggedError<OwnerOnly>()("OwnerOnly", {}) {
  override get message(): string {
    return "Only the owner of the account may do this";
  }
}

/** A signed-in login. */
export interface Login {
  readonly id: string;
  readonly vault: string;
  readonly member: number;
  readonly owner: boolean;
}

export interface Entry {
  readonly seq: number;
  readonly epoch: number;
  readonly copy: boolean;
  readonly prev: string;
  readonly data: Uint8Array;
}

/** What a login is made of: derived from a person's account key, which this server never gets. */
export interface Credentials {
  readonly id: string;
  /** SHA-256 of the bearer secret. */
  readonly secret: Uint8Array;
}

/** A change of keys. All of it happens, or none. */
export interface Rekey {
  /** The vault's key, sealed for this login. */
  readonly keyring: Uint8Array;
  /**
   * The epoch of that key. It must be the account's: a login left with an older one could not take
   * the key its owner handed over meanwhile.
   */
  readonly opens: number;
  /**
   * A new account key: every other device of the login holds the old one and is signed out. What
   * the login keeps was sealed by the old one too, and comes sealed again.
   */
  readonly credentials?: {
    readonly login: Credentials;
    readonly records: ReadonlyMap<string, Uint8Array>;
  };
  /**
   * The owner starts a new epoch: the account as one full copy under a new key, and that key for
   * each member who stays. The others lose their logins.
   */
  readonly epoch?: {
    readonly copy: Entry;
    readonly handovers: ReadonlyMap<number, Uint8Array>;
  };
}

/** An entry as it is kept: its data in the parts a row can hold. */
export type KeptEntry = Omit<Entry, "data"> & { readonly parts: ReadonlyArray<Uint8Array> };

type Db<A, E = never> = Effect.Effect<A, E | Database.DatabaseError>;
/** What a signed-in login asks for. Each call checks that it is still there. */
type Asked<A, E = never> = Db<A, E | LoginGone>;

/**
 * The accounts of the apps, sealed on their readers' devices (docs/internals/encryption.md). This
 * service keeps bytes in order and says who may have them. It cannot open any.
 */
export class Vaults extends Context.Service<
  Vaults,
  {
    /** Makes an account: an empty vault and its owner's login. */
    readonly create: (
      vault: string,
      member: number,
      owner: Credentials & { readonly keyring: Uint8Array },
    ) => Db<void, Taken>;
    /** Makes a login for someone else. It is theirs once their app replaced its key. */
    readonly invite: (
      login: Login,
      member: number,
      credentials: Credentials & { readonly keyring: Uint8Array },
    ) => Asked<void, Taken | OwnerOnly | VaultFull>;
    /** The login with this id, and the SHA-256 of its secret. */
    readonly login: (id: string) => Db<(Login & { readonly secret: Uint8Array }) | undefined>;
    readonly account: (login: Login) => Asked<{
      readonly epoch: number;
      readonly keyring: Uint8Array;
      readonly handover: Uint8Array | null;
      readonly members: ReadonlyArray<number>;
    }>;
    readonly rekey: (
      login: Login,
      change: Rekey,
    ) => Asked<void, Taken | OwnerOnly | Behind | VaultFull>;
    /**
     * Deletes the login and what it keeps. With an owner goes the whole account: its entries and
     * the logins of everyone it is shared with.
     */
    readonly remove: (login: Login) => Asked<void>;
    /** The entries after `after`, oldest first. Nothing is left from before a full copy. */
    readonly read: (
      login: Login,
      after: number,
    ) => Asked<{
      readonly head: number;
      readonly epoch: number;
      readonly entries: ReadonlyArray<KeptEntry>;
    }>;
    /** Adds the next entry. A full copy deletes every entry before it. */
    readonly append: (login: Login, entry: Entry) => Asked<void, Behind | VaultFull>;
    readonly record: (
      login: Login,
      name: string,
    ) => Asked<{ readonly version: number; readonly data: Uint8Array } | undefined>;
    /** Writes a record over its version `over` (0 for none yet); the new version. */
    readonly saveRecord: (
      login: Login,
      name: string,
      over: number,
      data: Uint8Array,
    ) => Asked<number, Behind>;
    readonly removeRecord: (login: Login, name: string) => Asked<void>;
  }
>()("aqmoney/server/vaults/Vaults") {}

/** A row of a Durable Object holds 8 MB, and a request and its answer share 128 MB of memory. */
const partSize = 1 << 20;
/** A hundred thousand transactions are about half of it. */
const maxVault = 32 << 20;
/** People who share an account, its owner included. */
const maxMembers = 16;

const { failed } = Database;

const byName = (login: Login, name: string) =>
  and(eq(records.login, login.id), eq(records.name, name));

const make = Effect.gen(function* () {
  const db = yield* Database.Database;

  /** A failed statement as a DatabaseError; the service's own refusals stay what they are. */
  const transaction = <A, E>(
    operation: string,
    work: Effect.Effect<A, E | Database.DatabaseError>,
  ): Db<A, E> =>
    db
      .transaction(() => work)
      .pipe(
        Effect.catchTag("SqlError", (cause) =>
          Effect.fail(new Database.DatabaseError({ operation, cause })),
        ),
      );

  const stateOf = (vault: string) =>
    db
      .select({ head: vaults.head, epoch: vaults.epoch, size: vaults.size })
      .from(vaults)
      .where(eq(vaults.id, vault))
      .pipe(
        Effect.map((rows) => rows[0]),
        failed("look an account up"),
        // A login always has its vault.
        Effect.flatMap((state) =>
          state === undefined
            ? Effect.die(new Error("A login without a vault"))
            : Effect.succeed(state),
        ),
      );

  /** Writes `entry` as the vault's next, in the caller's transaction. `epoch` is the one it must be made in. */
  const write = Effect.fnUntraced(function* (vault: string, entry: Entry, epoch: number) {
    const state = yield* stateOf(vault);
    if (entry.seq !== state.head + 1 || entry.epoch !== epoch) {
      return yield* new Behind();
    }
    const size = (entry.copy ? 0 : state.size) + entry.data.length;
    if (size > maxVault) {
      return yield* new VaultFull();
    }
    const { copy, prev, seq } = entry;
    // An entry is never empty, so it has a first part.
    for (let part = 0; part * partSize < entry.data.length; part++) {
      const data = Buffer.from(entry.data.subarray(part * partSize, (part + 1) * partSize));
      yield* db
        .insert(entries)
        .values({ vault, seq, part, epoch, copy, prev, data })
        .pipe(failed("write an entry"));
    }
    if (copy) {
      yield* db
        .delete(entries)
        .where(and(eq(entries.vault, vault), lt(entries.seq, seq)))
        .pipe(failed("drop the entries of a copy"));
    }
    yield* db
      .update(vaults)
      .set({ head: seq, epoch, size })
      .where(eq(vaults.id, vault))
      .pipe(failed("move an account on"));
  });

  const exists = (id: string) =>
    db
      .select({ id: logins.id })
      .from(logins)
      .where(eq(logins.id, id))
      .pipe(
        Effect.map((rows) => rows.length > 0),
        failed("look a login up"),
      );

  /**
   * One transaction for a login. Its request was signed before its body was read: since then the
   * login may have been deleted, or its key replaced because someone else had it.
   */
  const asked = <A, E>(
    login: Login,
    operation: string,
    work: Effect.Effect<A, E | Database.DatabaseError>,
  ): Asked<A, E> =>
    transaction(
      operation,
      Effect.flatMap(exists(login.id), (there) =>
        there ? work : Effect.fail<E | Database.DatabaseError | LoginGone>(new LoginGone()),
      ),
    );

  const membersOf = (vault: string) =>
    db
      .select({ member: logins.member })
      .from(logins)
      .where(eq(logins.vault, vault))
      .orderBy(asc(logins.member))
      .pipe(
        Effect.map((rows) => rows.map(({ member }) => member)),
        failed("list an account's members"),
      );

  const addLogin = Effect.fnUntraced(function* (
    vault: string,
    member: number,
    owner: boolean,
    { id, keyring, secret }: Credentials & { readonly keyring: Uint8Array },
  ) {
    if ((yield* exists(id)) || (yield* membersOf(vault)).includes(member)) {
      return yield* new Taken();
    }
    yield* db
      .insert(logins)
      .values({
        id,
        vault,
        member,
        owner,
        secret: Buffer.from(secret),
        keyring: Buffer.from(keyring),
      })
      .pipe(failed("create a login"));
  });

  return Vaults.of({
    create: Effect.fn("Vaults.create")(function* (vault, member, owner) {
      yield* transaction(
        "create an account",
        Effect.gen(function* () {
          const [known] = yield* db
            .select({ id: vaults.id })
            .from(vaults)
            .where(eq(vaults.id, vault))
            .pipe(failed("look an account up"));
          if (known !== undefined) {
            return yield* new Taken();
          }
          yield* db
            .insert(vaults)
            .values({ id: vault, epoch: 1, head: 0, size: 0 })
            .pipe(failed("create an account"));
          yield* addLogin(vault, member, true, owner);
        }),
      );
    }),

    invite: Effect.fn("Vaults.invite")(function* (login, member, credentials) {
      if (!login.owner) {
        return yield* new OwnerOnly();
      }
      yield* asked(
        login,
        "invite someone",
        Effect.gen(function* () {
          if ((yield* membersOf(login.vault)).length >= maxMembers) {
            return yield* new VaultFull();
          }
          yield* addLogin(login.vault, member, false, credentials);
        }),
      );
    }),

    login: Effect.fn("Vaults.login")(function* (id) {
      const [row] = yield* db
        .select({
          id: logins.id,
          vault: logins.vault,
          member: logins.member,
          owner: logins.owner,
          secret: logins.secret,
        })
        .from(logins)
        .where(eq(logins.id, id))
        .pipe(failed("look a login up"));
      return row;
    }),

    account: Effect.fn("Vaults.account")(function* (login) {
      const [row] = yield* db
        .select({ epoch: vaults.epoch, keyring: logins.keyring, handover: logins.handover })
        .from(logins)
        .innerJoin(vaults, eq(vaults.id, logins.vault))
        .where(eq(logins.id, login.id))
        .pipe(failed("read an account"));
      return row === undefined
        ? yield* new LoginGone()
        : { ...row, members: yield* membersOf(login.vault) };
    }),

    rekey: Effect.fn("Vaults.rekey")(function* (login, { credentials, epoch, keyring, opens }) {
      if (epoch !== undefined && !login.owner) {
        return yield* new OwnerOnly();
      }
      yield* asked(
        login,
        "change keys",
        Effect.gen(function* () {
          const state = yield* stateOf(login.vault);
          if (opens !== (epoch === undefined ? state.epoch : state.epoch + 1)) {
            return yield* new Behind();
          }
          if (epoch !== undefined) {
            yield* write(login.vault, epoch.copy, opens);
            for (const member of yield* membersOf(login.vault)) {
              const handover = epoch.handovers.get(member);
              const other = and(eq(logins.vault, login.vault), eq(logins.member, member));
              if (member === login.member) {
                continue;
              }
              yield* (
                handover === undefined
                  ? db.delete(logins).where(other)
                  : db
                      .update(logins)
                      .set({ handover: Buffer.from(handover) })
                      .where(other)
              ).pipe(failed("hand a key over"));
            }
          }
          const mine = { keyring: Buffer.from(keyring), handover: null };
          if (credentials === undefined) {
            yield* db
              .update(logins)
              .set(mine)
              .where(eq(logins.id, login.id))
              .pipe(failed("keep a key"));
            return;
          }
          const { login: next, records: sealed } = credentials;
          if (yield* exists(next.id)) {
            return yield* new Taken();
          }
          yield* db.delete(records).where(eq(records.login, login.id)).pipe(failed("drop records"));
          yield* db
            .update(logins)
            .set({ ...mine, id: next.id, secret: Buffer.from(next.secret) })
            .where(eq(logins.id, login.id))
            .pipe(failed("replace a login"));
          for (const [name, data] of sealed) {
            yield* db
              .insert(records)
              .values({ login: next.id, name, version: 1, data: Buffer.from(data) })
              .pipe(failed("write a record"));
          }
        }),
      );
    }),

    remove: Effect.fn("Vaults.remove")(function* (login) {
      yield* asked(
        login,
        "delete an account",
        // The rest goes with the row (persistence/schema/vaults.ts cascades).
        Effect.asVoid(
          login.owner
            ? db.delete(vaults).where(eq(vaults.id, login.vault))
            : db.delete(logins).where(eq(logins.id, login.id)),
        ).pipe(failed("delete an account")),
      );
    }),

    read: Effect.fn("Vaults.read")(function* (login, after) {
      const { vault } = login;
      return yield* asked(
        login,
        "read entries",
        Effect.gen(function* () {
          const { epoch, head } = yield* stateOf(vault);
          const rows =
            after >= head
              ? []
              : yield* db
                  .select()
                  .from(entries)
                  .where(and(eq(entries.vault, vault), gt(entries.seq, after)))
                  .orderBy(asc(entries.seq), asc(entries.part))
                  .pipe(failed("read entries"));
          const found = new Map<number, Omit<KeptEntry, "parts"> & { parts: Array<Uint8Array> }>();
          for (const { copy, data, epoch: made, prev, seq } of rows) {
            const entry = found.get(seq) ?? { seq, epoch: made, copy, prev, parts: [] };
            entry.parts.push(data);
            found.set(seq, entry);
          }
          return { head, epoch, entries: [...found.values()] };
        }),
      );
    }),

    append: Effect.fn("Vaults.append")(function* (login, entry) {
      yield* asked(
        login,
        "append an entry",
        Effect.gen(function* () {
          const { epoch } = yield* stateOf(login.vault);
          yield* write(login.vault, entry, epoch);
        }),
      );
    }),

    record: Effect.fn("Vaults.record")(function* (login, name) {
      const [row] = yield* asked(
        login,
        "read a record",
        db
          .select({ version: records.version, data: records.data })
          .from(records)
          .where(byName(login, name))
          .pipe(failed("read a record")),
      );
      return row;
    }),

    saveRecord: Effect.fn("Vaults.saveRecord")(function* (login, name, over, bytes) {
      const data = Buffer.from(bytes);
      const version = over + 1;
      const written = yield* asked(
        login,
        "write a record",
        (over === 0
          ? db
              .insert(records)
              .values({ login: login.id, name, version, data })
              .onConflictDoNothing()
              .returning({ version: records.version })
          : db
              .update(records)
              .set({ version: sql`${records.version} + 1`, data })
              .where(and(byName(login, name), eq(records.version, over)))
              .returning({ version: records.version })
        ).pipe(failed("write a record")),
      );
      return written.length > 0 ? version : yield* new Behind();
    }),

    removeRecord: Effect.fn("Vaults.removeRecord")(function* (login, name) {
      yield* asked(
        login,
        "delete a record",
        Effect.asVoid(db.delete(records).where(byName(login, name))).pipe(
          failed("delete a record"),
        ),
      );
    }),
  });
});

export const layer = Layer.effect(Vaults, make);
