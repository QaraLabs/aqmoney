import { hkdfSync } from "node:crypto";

import { eq } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { open, seal } from "../banks/seal.ts";
import * as ServerConfig from "../config.ts";
import * as Database from "../persistence/Database.ts";
import { savedPreferences, savedSetups } from "../persistence/schema/users.ts";

/** What a user keeps here: where the web app's data is, and the ZenMoney token it needs. */
export const SavedSetup = Schema.Struct({
  backend: Schema.Literals(["zenmoney", "aqmoney"]),
  zenmoneyToken: Schema.NonEmptyString.pipe(Schema.check(Schema.isMaxLength(4096))),
});
export type SavedSetup = typeof SavedSetup.Type;

const Stored = Schema.fromJsonString(SavedSetup);
const encode = Schema.encodeSync(Stored);
const decode = Schema.decodeUnknownOption(Stored);

/**
 * Each user's synced settings, and their saved setup, sealed with a key derived from the auth secret, so a copy of the
 * database alone does not give a token away. A changed secret makes what is kept unreadable, and
 * it reads as nothing saved.
 */
export class Setup extends Context.Service<
  Setup,
  {
    readonly get: (user: number) => Effect.Effect<SavedSetup | null, Database.DatabaseError>;
    readonly put: (user: number, setup: SavedSetup) => Effect.Effect<void, Database.DatabaseError>;
    readonly remove: (user: number) => Effect.Effect<void, Database.DatabaseError>;
    /** The user's synced settings, each value as the JSON text it was saved as. */
    readonly preferences: (
      user: number,
    ) => Effect.Effect<
      ReadonlyArray<{ readonly key: string; readonly value: string }>,
      Database.DatabaseError
    >;
    /** Sets the settings given and leaves the others, so two devices do not undo each other. */
    readonly putPreferences: (
      user: number,
      values: ReadonlyArray<readonly [key: string, json: string]>,
    ) => Effect.Effect<void, Database.DatabaseError>;
  }
>()("aqmoney/server/setup/Setup") {}

/** What ties a sealed value to its user's row. */
const associated = (user: number) => `saved_setups/sealed/${user}`;

const make = Effect.gen(function* () {
  const db = yield* Database.Database;
  const { authSecret } = yield* ServerConfig.ServerConfig;
  const key = Buffer.from(
    hkdfSync("sha256", Redacted.value(authSecret), "", "aqmoney/saved-setup", 32),
  );

  const get = Effect.fn("Setup.get")(function* (user: number) {
    const [row] = yield* db
      .select({ sealed: savedSetups.sealed })
      .from(savedSetups)
      .where(eq(savedSetups.user, user))
      .pipe(Database.failed("read a saved setup"));
    if (row === undefined) {
      return null;
    }
    return Option.getOrNull(decode(open(key, row.sealed, associated(user))));
  });

  const put = Effect.fn("Setup.put")(function* (user: number, setup: SavedSetup) {
    const sealed = seal(key, encode(setup), associated(user));
    yield* db
      .insert(savedSetups)
      .values({ user, sealed })
      .onConflictDoUpdate({ target: savedSetups.user, set: { sealed } })
      .pipe(Database.failed("save a setup"));
  });

  const remove = Effect.fn("Setup.remove")(function* (user: number) {
    yield* db
      .delete(savedSetups)
      .where(eq(savedSetups.user, user))
      .pipe(Database.failed("delete a saved setup"));
  });

  const preferences = Effect.fn("Setup.preferences")(function* (user: number) {
    return yield* db
      .select({ key: savedPreferences.key, value: savedPreferences.value })
      .from(savedPreferences)
      .where(eq(savedPreferences.user, user))
      .pipe(Database.failed("read synced settings"));
  });

  const putPreferences = Effect.fn("Setup.putPreferences")(function* (
    user: number,
    values: ReadonlyArray<readonly [key: string, json: string]>,
  ) {
    yield* Effect.forEach(values, ([key, value]) =>
      db
        .insert(savedPreferences)
        .values({ user, key, value })
        .onConflictDoUpdate({
          target: [savedPreferences.user, savedPreferences.key],
          set: { value },
        })
        .pipe(Database.failed("save a synced setting")),
    );
  });

  return Setup.of({ get, put, remove, preferences, putPreferences });
});

export const layer = Layer.effect(Setup, make);
