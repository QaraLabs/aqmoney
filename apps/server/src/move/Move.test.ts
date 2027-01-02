// An account made with an email and a password leaves this server whole, and then is gone from it.
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { hash as fingerprint } from "@aqmoney/engine/zenmoney/Links.ts";
import { assert, it } from "@effect/vitest";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as Auth from "../auth/Auth.ts";
import * as Database from "../persistence/Database.ts";
import { user } from "../persistence/schema/auth.ts";
import { deletions, objects } from "../persistence/schema/documents.ts";
import { mcpContextItems, mcpSchedules } from "../persistence/schema/mcp.ts";
import { savedPreferences, savedSetups, zenUsers } from "../persistence/schema/users.ts";
import { zenmoneyLinks, zenmoneySynced } from "../persistence/schema/zenmoney.ts";
import { layerAdmin, layerApp } from "../server.ts";
import * as Setup from "../setup/Setup.ts";
import { layerConfig } from "../testing.ts";
import * as Links from "../zenmoney/Links.ts";
import * as Move from "./Move.ts";

/** As in a Durable Object: nothing else writes to the database, so nothing tells a cache to look again. */
const layerAlone = Layer.fresh(
  Move.layer.pipe(
    Layer.provideMerge(Setup.layer),
    Layer.provide(
      Layer.succeed(Database.DataVersion, Database.DataVersion.of({ current: Effect.succeed(0) })),
    ),
  ),
);
const layerServer = Layer.mergeAll(layerApp, layerAlone).pipe(
  Layer.provideMerge(layerAdmin),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig("http://localhost")),
  Layer.provide(NodeServices.layer),
);

const password = "a long test password";

const signUp = Effect.fnUntraced(function* (email: string) {
  const auth = yield* Auth.Auth;
  yield* auth.createUser({
    email,
    name: "Test",
    password: Redacted.make(password),
    currency: "RUB",
    countryCode: undefined,
  });
  return Redacted.value((yield* auth.createToken(email)).token);
});

const call = (method: "POST" | "DELETE", path: string, body: unknown, token?: string) =>
  HttpClientRequest.make(method)(path).pipe(
    token === undefined ? (request) => request : HttpClientRequest.bearerToken(token),
    HttpClientRequest.bodyJsonUnsafe(body),
    HttpClient.execute,
  );

const Moved = Schema.Struct({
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
});
const decodeMoved = Schema.decodeUnknownEffect(Moved);
const decodeMember = Schema.decodeUnknownEffect(Schema.Struct({ id: Schema.Number }));

const guess = (text: string) =>
  call("POST", "/v1/move", { email: "sara@example.com", password: text });

it.layer(layerServer)("move", (it) => {
  it.effect("hands everything over, for the password alone, and then deletes it", () =>
    Effect.gen(function* () {
      const db = yield* Database.Database;
      const token = yield* signUp("dana@example.com");
      const others = yield* signUp("timur@example.com");
      const empty = { currentClientTimestamp: 0, serverTimestamp: 0 };
      assert.strictEqual((yield* call("POST", "/v8/diff/", empty, token)).status, 200);
      assert.strictEqual((yield* call("POST", "/v8/diff/", empty, others)).status, 200);
      const [own] = yield* db.select().from(zenUsers);
      assert.isDefined(own);
      const space = own.id;
      // One of everything that is kept outside the documents.
      yield* db.insert(deletions).values({ space, object: "tag", id: "gone", stamp: 7 });
      yield* db.insert(mcpSchedules).values({ space, id: "plan" });
      yield* db.insert(mcpContextItems).values({
        space,
        id: "goal",
        type: "goal",
        data: '{"title":"Flat"}',
        created: 1,
        changed: 2,
      });
      yield* db.insert(zenmoneyLinks).values({ space, cursor: 5, zenmoneyUser: 6 });
      const [tag] = yield* db.select().from(objects).where(eq(objects.kind, "tag"));
      assert.isDefined(tag);
      yield* db.insert(zenmoneySynced).values([
        { space, kind: "tag", id: tag.id, hash: Links.hash(tag.data) },
        { space, kind: "tag", id: "t", hash: "h" },
      ]);
      yield* db.insert(savedPreferences).values({ user: space, key: "theme", value: '"dark"' });

      const credentials = { email: " Dana@Example.com ", password };
      const wrong = yield* call("POST", "/v1/move", { ...credentials, password: "wrong" });
      assert.deepStrictEqual(
        [wrong.status, yield* wrong.json],
        [401, { error: "wrong_credentials" }],
      );

      const answer = yield* call("POST", "/v1/move", credentials);
      assert.strictEqual(answer.status, 200);
      const moved = yield* decodeMoved(yield* answer.json);
      assert.strictEqual(moved.member, space);
      assert.deepStrictEqual(moved.settings, { theme: '"dark"' });
      assert.deepStrictEqual(moved.change.tombstones, [{ object: "tag", id: "gone", stamp: 7 }]);
      const of = (kind: string) => moved.change.put.filter(([name]) => name === kind);
      assert.lengthOf(of("tag"), 21);
      assert.lengthOf(of("account"), 1);
      assert.deepStrictEqual(
        of("user").map(([, , row]) => row["id"]),
        [space],
      );
      assert.deepStrictEqual(of("schedule"), [["schedule", "plan", { id: "plan" }]]);
      assert.deepStrictEqual(of("zenmoneyLink"), [
        ["zenmoneyLink", "link", { cursor: 5, zenmoneyUser: 6 }],
      ]);
      // What was in step with ZenMoney is so by the app's own fingerprint; the rest is not.
      const fingerprints = of("zenmoneySynced").map(([, , { hash }]) => hash);
      const inStep = of("tag").find(([, id]) => id === tag.id)?.[2];
      assert.isDefined(inStep);
      assert.sameMembers(fingerprints, [fingerprint(inStep), "h"]);
      assert.deepStrictEqual(of("contextItem"), [
        [
          "contextItem",
          "goal",
          {
            id: "goal",
            type: "goal",
            data: '{"title":"Flat"}',
            created: 1,
            changed: 2,
            deleted: false,
          },
        ],
      ]);
      // Reading it changes nothing.
      assert.strictEqual((yield* call("POST", "/v1/move", credentials)).status, 200);

      // Only what was taken out is deleted: another device may have written since.
      yield* db.insert(mcpSchedules).values({ space, id: "late" });
      const removal = { ...credentials, state: moved.state };
      assert.strictEqual((yield* call("DELETE", "/v1/move", credentials)).status, 400);
      assert.strictEqual((yield* call("DELETE", "/v1/move", removal)).status, 409);
      const again = yield* decodeMoved(yield* (yield* call("POST", "/v1/move", credentials)).json);
      assert.lengthOf(again.change.put, moved.change.put.length + 1);
      const { state } = again;
      assert.strictEqual(
        (yield* call("DELETE", "/v1/move", { ...credentials, state })).status,
        204,
      );
      const left = [
        yield* db.select().from(zenUsers),
        yield* db.select({ space: objects.space }).from(objects),
        yield* db.select({ space: deletions.space }).from(deletions),
        yield* db.select({ space: mcpContextItems.space }).from(mcpContextItems),
        yield* db.select({ space: mcpSchedules.space }).from(mcpSchedules),
        yield* db.select({ space: zenmoneyLinks.space }).from(zenmoneyLinks),
        yield* db.select({ space: zenmoneySynced.space }).from(zenmoneySynced),
        yield* db.select({ space: savedPreferences.user }).from(savedPreferences),
        yield* db.select({ space: savedSetups.user }).from(savedSetups),
      ];
      assert.notInclude(JSON.stringify(left), String(space));
      assert.notInclude(JSON.stringify(yield* db.select().from(user)), "dana");
      assert.strictEqual((yield* call("POST", "/v8/diff/", empty, token)).status, 401);
      assert.strictEqual((yield* call("POST", "/v1/move", credentials)).status, 401);
      // The other account is as it was.
      assert.strictEqual((yield* call("POST", "/v8/diff/", empty, others)).status, 200);
    }),
  );

  it.effect("takes a shared account whole, for its main user alone", () =>
    Effect.gen(function* () {
      const db = yield* Database.Database;
      const empty = { currentClientTimestamp: 0, serverTimestamp: 0 };
      const token = yield* signUp("main@example.com");
      assert.strictEqual((yield* call("POST", "/v8/diff/", empty, token)).status, 200);
      const guest = { email: "guest@example.com", name: "Aigul", password };
      assert.strictEqual((yield* call("POST", "/v1/members", guest, token)).status, 201);
      assert.strictEqual(
        (yield* call("POST", "/v1/move", { email: guest.email, password })).status,
        409,
      );
      const credentials = { email: "main@example.com", password };
      const moved = yield* decodeMoved(yield* (yield* call("POST", "/v1/move", credentials)).json);
      const people = moved.change.put.filter(([kind]) => kind === "user");
      assert.lengthOf(people, 2);
      assert.strictEqual(moved.members, 1);
      const { state } = moved;
      assert.strictEqual(
        (yield* call("DELETE", "/v1/move", { ...credentials, state })).status,
        204,
      );
      const logins = JSON.stringify(yield* db.select().from(user));
      assert.notInclude(logins, "guest@example.com");
      const left = (yield* db.select().from(zenUsers)).map(({ id }) => id);
      assert.notIncludeMembers(
        left,
        people.map(([, , row]) => Number(row["id"])),
      );
    }),
  );

  it.effect("does not bring back someone who was removed", () =>
    Effect.gen(function* () {
      const empty = { currentClientTimestamp: 0, serverTimestamp: 0 };
      const token = yield* signUp("owner@example.com");
      assert.strictEqual((yield* call("POST", "/v8/diff/", empty, token)).status, 200);
      const guest = { email: "gone@example.com", name: "Aigul", password };
      const added = yield* decodeMember(
        yield* (yield* call("POST", "/v1/members", guest, token)).json,
      );
      const path = `/v1/members/${added.id}`;
      assert.strictEqual((yield* call("DELETE", path, { accounts: "general" }, token)).status, 204);
      const credentials = { email: "owner@example.com", password };
      const moved = yield* decodeMoved(yield* (yield* call("POST", "/v1/move", credentials)).json);
      const people = moved.change.put.filter(([kind]) => kind === "user");
      assert.sameDeepMembers(
        people.map(([, , row]) => [row["id"], row["removed"]]),
        [
          [moved.member, undefined],
          [added.id, true],
        ],
      );
      assert.strictEqual(moved.members, 0);
    }),
  );

  it.effect("leaves no settings behind for the next one with its number", () =>
    Effect.gen(function* () {
      const db = yield* Database.Database;
      const empty = { currentClientTimestamp: 0, serverTimestamp: 0 };
      const open = Effect.fnUntraced(function* (email: string) {
        const token = yield* signUp(email);
        assert.strictEqual((yield* call("POST", "/v8/diff/", empty, token)).status, 200);
        const users = yield* db.select().from(zenUsers);
        return Math.max(...users.map(({ id }) => id));
      });
      const setups = yield* Setup.Setup;
      const move = yield* Move.Move;
      const number = yield* open("first@example.com");
      yield* setups.putPreferences(number, [["theme", '"dark"']]);
      const { state } = yield* move.read("first@example.com", Redacted.make(password));
      yield* move.remove("first@example.com", Redacted.make(password), state);
      assert.strictEqual(yield* open("second@example.com"), number);
      assert.deepStrictEqual(yield* setups.preferences(number), []);
    }),
  );

  it.effect("does not let passwords be guessed", () =>
    Effect.gen(function* () {
      yield* signUp("sara@example.com");
      for (let n = 0; n < 5; n++) {
        assert.strictEqual((yield* guess(`guess ${n}`)).status, 401);
      }
      assert.strictEqual((yield* guess(password)).status, 429);
      assert.strictEqual((yield* guess("x".repeat(129))).status, 400);
    }),
  );
});
