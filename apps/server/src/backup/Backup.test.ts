import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { layerServer, post, signUp, space, zenmoneyAccount } from "../zenmoney/testing.ts";

import * as Schema from "effect/Schema";

const layer = layerServer(() => new Response(JSON.stringify(zenmoneyAccount)));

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

const get = (token: string | undefined) =>
  HttpClientRequest.get("/v1/export").pipe(
    token === undefined ? (request) => request : HttpClientRequest.bearerToken(token),
    HttpClient.execute,
  );

const fullSync = (token: string) =>
  HttpClientRequest.post("/v8/diff/").pipe(
    HttpClientRequest.bearerToken(token),
    HttpClientRequest.bodyJsonUnsafe({ currentClientTimestamp: 1_800_000_000, serverTimestamp: 0 }),
    HttpClient.execute,
    Effect.flatMap((response) => response.json),
  );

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
    const token = yield* signUp;
    yield* post("/v1/import/zenmoney", token, { token: "zenmoney-secret" });

    const response = yield* get(token);
    assert.strictEqual(response.status, 200);
    assert.include(response.headers["content-type"] ?? "", "application/json");
    assert.include(response.headers["content-disposition"] ?? "", "attachment");
    const backup = yield* decodeBackup(yield* response.json);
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

it.effect("refuses to export without a token", () =>
  Effect.gen(function* () {
    assert.strictEqual((yield* get(undefined)).status, 401);
  }).pipe(Effect.provide(layer)),
);

it.effect("restores a backup into a new account, once", () =>
  Effect.gen(function* () {
    const token = yield* signUp;
    const restored = yield* post("/v1/import/backup", token, file);
    assert.deepStrictEqual(restored, {
      status: 200,
      json: {
        imported: {
          account: 2,
          tag: 1,
          merchant: 0,
          reminder: 0,
          reminderMarker: 0,
          transaction: 1,
          budget: 0,
        },
      },
    });

    const sync = yield* decodeSync(yield* fullSync(token));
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

    // The account is no longer new.
    assert.deepStrictEqual(yield* post("/v1/import/backup", token, file), {
      status: 409,
      json: { error: "account_not_empty" },
    });
  }).pipe(Effect.provide(layer)),
);

it.effect("refuses what is not a backup, and a backup that names an unknown currency", () =>
  Effect.gen(function* () {
    const token = yield* signUp;
    const refused = (body: unknown) => post("/v1/import/backup", token, body);
    for (const body of [
      {},
      { ...file, format: "other" },
      { ...file, version: 2 },
      { ...file, entities: "no" },
      { ...file, entities: { ...file.entities, user: [] } },
    ]) {
      assert.deepStrictEqual(yield* refused(body), {
        status: 400,
        json: { error: "invalid_backup" },
      });
    }
    const unknown = {
      ...file,
      entities: {
        ...file.entities,
        instrument: [...file.entities.instrument, { id: 99, shortTitle: "XXX" }],
        account: file.entities.account.map((row) => ({ ...row, instrument: 99 })),
      },
    };
    assert.deepStrictEqual(yield* refused(unknown), {
      status: 422,
      json: { error: "unknown_instrument", codes: ["XXX"] },
    });
    // Nothing of the refused files was written.
    assert.strictEqual((yield* refused(file)).status, 200);
    assert.strictEqual((yield* post("/v1/import/backup", undefined, file)).status, 401);
  }).pipe(Effect.provide(layer)),
);
