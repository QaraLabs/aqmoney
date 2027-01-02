import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  layerEngine,
  importAccount,
  fullSync,
  signUp,
  space,
  zenmoneyAccount,
} from "../zenmoney/testing.ts";
import * as Backup from "./Backup.ts";

const layer = layerEngine(() => new Response(JSON.stringify(zenmoneyAccount)));

/** A backup of the made-up account, as a file. */
const file = {
  format: "aqmoney-backup",
  version: 1,
  exportedAt: "2026-12-01T00:00:00.000Z",
  entities: {
    instrument: zenmoneyAccount.instrument,
    user: zenmoneyAccount.user,
    account: zenmoneyAccount.account,
    tag: zenmoneyAccount.tag,
    transaction: zenmoneyAccount.transaction,
  },
};

const decodeBackup = Schema.decodeUnknownEffect(
  Schema.Struct({
    format: Schema.String,
    version: Schema.Number,
    exportedAt: Schema.String,
    entities: Schema.Record(
      Schema.String,
      Schema.Array(
        Schema.Struct({
          title: Schema.optional(Schema.NullOr(Schema.String)),
          balance: Schema.optional(Schema.NullOr(Schema.Number)),
        }),
      ),
    ),
  }),
);
const decodeSync = Schema.decodeUnknownEffect(
  Schema.Struct({
    user: Schema.Array(Schema.Struct({ id: Schema.Number })),
    account: Schema.Array(
      Schema.Struct({ title: Schema.String, instrument: Schema.Number, balance: Schema.Number }),
    ),
  }),
);

it.effect("exports the account as a backup file", () =>
  Effect.gen(function* () {
    const caller = yield* signUp;
    yield* importAccount();
    const service = yield* Backup.Backup;
    const backup = yield* decodeBackup(yield* service.export(caller));
    assert.strictEqual(backup.format, "aqmoney-backup");
    assert.strictEqual(backup.version, 1);
    assert.strictEqual(backup.exportedAt, "2027-01-15T08:00:00.000Z");
    // The person's objects and the currencies they use; not the dictionaries every account has.
    assert.deepStrictEqual(Object.keys(backup.entities).toSorted(), [
      "account",
      "budget",
      "instrument",
      "merchant",
      "reminder",
      "reminderMarker",
      "tag",
      "transaction",
      "user",
    ]);
    assert.deepStrictEqual(
      backup.entities["account"]
        ?.map(({ title, balance }) => ({ title, balance }))
        .toSorted((a, b) => (a.title ?? "").localeCompare(b.title ?? "")),
      [
        { title: "Debt", balance: 0 },
        { title: "Wallet", balance: 87.5 },
      ],
    );
    assert.deepStrictEqual(
      backup.entities["tag"]?.map(({ title }) => title),
      ["Imported"],
    );
  }).pipe(Effect.provide(layer)),
);

it.effect("restores a backup into a new account, once", () =>
  Effect.gen(function* () {
    yield* signUp;
    const service = yield* Backup.Backup;
    assert.deepStrictEqual(yield* service.restore(space, file), {
      account: 2,
      tag: 1,
      merchant: 0,
      reminder: 0,
      reminderMarker: 0,
      transaction: 1,
      budget: 0,
    });
    const sync = yield* decodeSync(yield* fullSync);
    assert.deepStrictEqual(
      sync.account
        .map(({ title, instrument, balance }) => ({ title, instrument, balance }))
        .toSorted((a, b) => a.title.localeCompare(b.title)),
      [
        // Currencies are matched by code: these are our ids, not the file's.
        { title: "Debt", instrument: 643, balance: 0 },
        { title: "Wallet", instrument: 840, balance: 87.5 },
      ],
    );
    assert.deepStrictEqual(
      sync.user.map(({ id }) => id),
      [space],
    );

    assert.strictEqual((yield* Effect.flip(service.restore(space, file)))._tag, "AccountNotEmpty");
  }).pipe(Effect.provide(layer)),
);

it.effect("refuses what is not a backup, and a backup that names an unknown currency", () =>
  Effect.gen(function* () {
    yield* signUp;
    const service = yield* Backup.Backup;
    for (const body of [
      {},
      { ...file, format: "other" },
      { ...file, version: 2 },
      { ...file, entities: "no" },
      { ...file, entities: { ...file.entities, user: [] } },
    ]) {
      assert.strictEqual((yield* Effect.flip(service.restore(space, body)))._tag, "InvalidBackup");
    }
    const unknown = {
      ...file,
      entities: {
        ...file.entities,
        instrument: [...file.entities.instrument, { id: 99, shortTitle: "XXX" }],
        account: file.entities.account.map((row) => ({ ...row, instrument: 99 })),
      },
    };
    const error = yield* Effect.flip(service.restore(space, unknown));
    assert.strictEqual(error._tag, "UnknownInstrument");
    if (error._tag === "UnknownInstrument") {
      assert.deepStrictEqual(error.codes, ["XXX"]);
    }
    yield* service.restore(space, file);
  }).pipe(Effect.provide(layer)),
);
