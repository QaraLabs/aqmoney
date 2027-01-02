// An account made with an email and a password leaves this server whole, and then is gone from it.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { hash as fingerprint } from "@aqmoney/engine/zenmoney/Links.ts";
import { assert, it } from "@effect/vitest";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as ServerConfig from "../config.ts";
import * as Database from "../persistence/Database.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
import * as old from "../persistence/schema/old.ts";
import { layerApp } from "../server.ts";
import { addOldAccounts, layerConfig, oldPassword } from "../testing.ts";

const layerServer = layerApp.pipe(
  Layer.provideMerge(NodeDatabase.layer),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provideMerge(layerConfig),
  Layer.provide(NodeServices.layer),
);

const call = (method: "POST" | "DELETE", body: unknown) =>
  HttpClientRequest.make(method)("/v1/move").pipe(
    HttpClientRequest.bodyJsonUnsafe(body),
    HttpClient.execute,
    Effect.flatMap((response) =>
      Effect.map(response.text, (text) => ({ status: response.status, text })),
    ),
  );
const read = (email: string, password = oldPassword) => call("POST", { email, password });

const Moved = Schema.fromJsonString(
  Schema.Struct({
    member: Schema.Number,
    members: Schema.Number,
    change: Schema.Struct({
      put: Schema.Array(
        Schema.Tuple([Schema.String, Schema.String, Schema.Record(Schema.String, Schema.Unknown)]),
      ),
      remove: Schema.Array(Schema.Unknown),
      tombstones: Schema.Array(Schema.Unknown),
    }),
    settings: Schema.Record(Schema.String, Schema.String),
    setup: Schema.Unknown,
    state: Schema.String,
  }),
);
const decodeMoved = Schema.decodeUnknownEffect(Moved);

it.layer(layerServer)("move", (it) => {
  it.effect("hands everything over, for the password alone, and then deletes it", () =>
    Effect.gen(function* () {
      yield* addOldAccounts;
      const db = yield* Database.Database;
      const email = " Dana@Example.com ";
      const wrong = { status: 401, text: '{"error":"wrong_credentials"}' };
      assert.deepStrictEqual(yield* read(email, "wrong"), wrong);
      assert.deepStrictEqual(yield* read("nobody@example.com"), wrong);

      const answer = yield* read(email);
      assert.strictEqual(answer.status, 200);
      const moved = yield* decodeMoved(answer.text);
      const space = moved.member;
      assert.strictEqual(moved.members, 1);
      assert.deepStrictEqual(moved.settings, { theme: '"dark"' });
      assert.deepStrictEqual(moved.setup, {
        backend: "aqmoney",
        zenmoneyToken: "a-made-up-zenmoney-token",
      });
      assert.lengthOf(moved.change.tombstones, 1);
      const of = (kind: string) => moved.change.put.filter(([name]) => name === kind);
      assert.lengthOf(of("tag"), 21);
      assert.lengthOf(of("account"), 2);
      assert.sameMembers(
        of("transaction").map(([, , row]) => row["outcome"]),
        [30, 12.5],
      );
      // Aigul has a login; Marat was removed, and the new account marks him so.
      assert.deepStrictEqual(
        of("user").map(([, , row]) => [row["email"], row["removed"]]),
        [
          ["dana@example.com", undefined],
          ["aigul@example.com", undefined],
          ["gone@example.com", true],
        ],
      );
      assert.lengthOf(of("schedule"), 1);
      assert.deepStrictEqual(of("zenmoneyLink"), [
        ["zenmoneyLink", "link", { cursor: 5, zenmoneyUser: 6 }],
      ]);
      assert.deepInclude(of("contextItem")[0]?.[2], { type: "goal", data: '{"title":"Flat"}' });
      // What was in step with ZenMoney is so by the app's own fingerprint; the rest is not.
      const now = new Map(moved.change.put.map(([, id, row]) => [id, fingerprint(row)]));
      assert.deepStrictEqual(
        of("zenmoneySynced").map(([, , { hash, id, kind }]) => [
          kind,
          hash === now.get(String(id)),
        ]),
        [
          ["tag", true],
          // stored as 12.50, which the app reads as 12.5
          ["transaction", true],
          ["transaction", false],
        ],
      );

      // Only what was taken out is deleted.
      yield* db.insert(old.mcpSchedules).values({ space, id: "late" });
      const credentials = { email, password: oldPassword };
      assert.strictEqual((yield* call("DELETE", credentials)).status, 400);
      const stale = yield* call("DELETE", { ...credentials, state: moved.state });
      assert.strictEqual(stale.status, 409);
      const again = yield* decodeMoved((yield* read(email)).text);
      assert.lengthOf(again.change.put, moved.change.put.length + 1);
      const gone = yield* call("DELETE", { ...credentials, state: again.state });
      assert.strictEqual(gone.status, 204);
      assert.deepStrictEqual(yield* read(email), wrong);

      // Nothing of it is left, in any table: neither hers nor Aigul's.
      const ids = new Set([space, ...of("user").map(([, id]) => Number(id))]);
      const [timur] = yield* db.select().from(old.user);
      const tables = [
        yield* db.select({ at: old.objects.space }).from(old.objects),
        yield* db.select({ at: old.deletions.space }).from(old.deletions),
        yield* db.select({ at: old.mcpContextItems.space }).from(old.mcpContextItems),
        yield* db.select({ at: old.mcpSchedules.space }).from(old.mcpSchedules),
        yield* db.select({ at: old.zenmoneyLinks.space }).from(old.zenmoneyLinks),
        yield* db.select({ at: old.zenmoneySynced.space }).from(old.zenmoneySynced),
        yield* db.select({ at: old.savedPreferences.user }).from(old.savedPreferences),
        yield* db.select({ at: old.savedSetups.user }).from(old.savedSetups),
        yield* db.select({ at: old.zenUsers.id }).from(old.zenUsers),
      ];
      assert.deepStrictEqual(
        tables.flat().filter(({ at }) => ids.has(at)),
        [],
      );
      assert.strictEqual(timur?.email, "timur@example.com");
      assert.lengthOf(yield* db.select().from(old.user), 1);
      assert.lengthOf(yield* db.select().from(old.account), 1);
      // The other account is as it was.
      assert.strictEqual((yield* read("timur@example.com")).status, 200);
      // Nor is anything of it left in the file, in the room that the rows took.
      const { dbPath } = yield* ServerConfig.ServerConfig;
      const reader = new DatabaseSync(dbPath);
      reader.exec("PRAGMA wal_checkpoint(TRUNCATE)");
      reader.close();
      const file = readFileSync(dbPath, "latin1");
      assert.isTrue(file.includes("timur@example.com"));
      assert.isFalse(file.includes("dana@example.com"));
    }),
  );

  it.effect("is for the one who owns the account", () =>
    Effect.gen(function* () {
      yield* addOldAccounts;
      assert.deepStrictEqual(yield* read("aigul@example.com"), {
        status: 409,
        text: '{"error":"shared_account"}',
      });
    }),
  );

  it.effect("leaves the token out when the server's secret is another one", () =>
    Effect.gen(function* () {
      yield* addOldAccounts;
      const db = yield* Database.Database;
      const [setup] = yield* db.select().from(old.savedSetups);
      assert.isDefined(setup);
      const sealed = Buffer.from(setup.sealed);
      sealed[20] = (sealed[20] ?? 0) ^ 1;
      yield* db.update(old.savedSetups).set({ sealed }).where(eq(old.savedSetups.user, setup.user));
      const moved = yield* decodeMoved((yield* read("dana@example.com")).text);
      assert.isNull(moved.setup);
      assert.isNotEmpty(moved.change.put);
    }),
  );

  it.effect("does not let passwords be guessed", () =>
    Effect.gen(function* () {
      yield* addOldAccounts;
      for (let n = 0; n < 5; n++) {
        assert.strictEqual((yield* read("timur@example.com", `guess ${n}`)).status, 401);
      }
      assert.strictEqual((yield* read("timur@example.com")).status, 429);
      assert.strictEqual((yield* read("timur@example.com", "x".repeat(129))).status, 400);
    }),
  );
});
