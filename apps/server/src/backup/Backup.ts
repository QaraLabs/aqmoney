import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as Json from "../json/Json.ts";
import type { DatabaseError } from "../persistence/Database.ts";
import type { Caller } from "../sync/access.ts";
import * as Sync from "../sync/Sync.ts";
import * as Importer from "../zenmoney/Importer.ts";
import { copied } from "../zenmoney/mirror.ts";
import type { InvalidZenMoneyData } from "../zenmoney/mirror.ts";
import { Diff } from "../zenmoney/ZenMoneyClient.ts";

/** The file is not an AqMoney backup, or holds no account of a person. */
export class InvalidBackup extends Schema.TaggedError<InvalidBackup>()("InvalidBackup", {}) {
  override get message(): string {
    return "The file is not an AqMoney backup";
  }
}

/** What a backup can fail with, as the routes answer it. */
export type Failure =
  | InvalidBackup
  | Importer.AccountNotEmpty
  | Importer.UnknownInstrument
  | InvalidZenMoneyData
  | DatabaseError;

const format = "aqmoney-backup";
const version = 1;

/**
 * What a backup holds: the person's settings, the entities an import copies, and the currencies
 * their accounts refer to by id. The countries and companies are the same for everyone.
 */
const kinds = ["instrument", "user", ...copied] as const;

const decodeDiff = Schema.decodeUnknownEffect(Diff);

/**
 * A whole account as one JSON file, and back. The file is what the web app's own Export writes
 * too: the entities as `/v8/diff/` sends them (`docs/internals/backup.md`).
 */
export class Backup extends Context.Service<
  Backup,
  {
    /**
     * The backup file's JSON text of what the caller sees of their space (sync/access.ts); amounts
     * are written exactly.
     */
    readonly export: (caller: Caller) => Effect.Effect<string, DatabaseError>;
    /**
     * Writes a backup file, read with `Json.parse`, into a new account (see `Importer.importDiff`).
     * Currencies are matched by code, so a backup of any AqMoney or ZenMoney account fits.
     */
    readonly restore: (
      space: number,
      file: Json.Members,
    ) => Effect.Effect<Importer.Imported, Failure>;
  }
>()("aqmoney/server/backup/Backup") {}

const make = Effect.gen(function* () {
  const importer = yield* Importer.Importer;
  const sync = yield* Sync.Sync;

  return Backup.of({
    export: Effect.fn("Backup.export")(function* (caller) {
      const now = yield* Clock.currentTimeMillis;
      // A full sync is the account as every client reads it.
      const answer = yield* sync
        .diff(caller, {
          currentClientTimestamp: new Json.Num(String(Math.floor(now / 1000))),
          serverTimestamp: new Json.Num("0"),
        })
        .pipe(
          // Our own request is valid, and ours to answer.
          Effect.catchTags({ ValidationError: Effect.die, ServerError: Effect.die }),
        );
      const diff = Json.parse(answer.body);
      const entities = Json.isMembers(diff) ? diff : {};
      return Json.stringify({
        format,
        version,
        exportedAt: new Date(now).toISOString(),
        entities: Object.fromEntries(kinds.map((kind) => [kind, entities[kind] ?? []])),
      });
    }),
    restore: Effect.fn("Backup.restore")(function* (space, file) {
      const entities = file["entities"];
      if (file["format"] !== format || Json.integer(file["version"]) !== version) {
        return yield* new InvalidBackup();
      }
      if (!Json.isMembers(entities)) {
        return yield* new InvalidBackup();
      }
      const diff = yield* decodeDiff({ ...entities, serverTimestamp: new Json.Num("0") }).pipe(
        Effect.mapError(() => new InvalidBackup()),
      );
      const user = Importer.owner(diff);
      if (user === undefined) {
        return yield* new InvalidBackup();
      }
      return yield* importer.importDiff(space, diff, user);
    }),
  });
});

export const layer = Layer.effect(Backup, make);
