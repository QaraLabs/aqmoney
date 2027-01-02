// What the tests of the tools share: the server over a synthetic dictionary with one user whose
// main currency is KZT, the clock at 2026-03-15 12:00 UTC, and a client that calls tools the way
// an MCP client does.
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpMethod from "effect/http/HttpMethod";
import * as TestClock from "effect/testing/TestClock";

import * as Auth from "../auth/Auth.ts";
import * as Database from "../persistence/Database.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
import { user as authUsers } from "../persistence/schema/auth.ts";
import { rates } from "../persistence/schema/rates.ts";
import { layerApi, layerHttp, layerZenMoney } from "../server.ts";
import * as Suggest from "../suggest/Suggest.ts";
import * as Documents from "../sync/Documents.ts";
import * as Sync from "../sync/Sync.ts";
import { layerConfig } from "../testing.ts";

import type * as Json from "../json/Json.ts";

export const publicUrl = "https://aqmoney.test";
export const token = "the-test-token";
/** The id the first user gets. */
export const user = 1_000_001;

export const request1 = "11111111-1111-4111-8111-111111111111";
export const request2 = "22222222-2222-4222-8222-222222222222";
export const request3 = "33333333-3333-4333-8333-333333333333";
export const request4 = "44444444-4444-4444-8444-444444444444";

/** The id of an object that does not exist. */
export const missing = "00000000-0000-4000-8000-00000000dead";

/** A value as an object; anything else reads as an empty one. */
export const members = (value: unknown): Json.Members =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};

export const list = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

export const data = (result: Json.Members) => list(result["data"]);

export const results = (result: Json.Members) => list(result["results"]).map(members);

/** A string property that must be one. */
export const text = (value: unknown): string => {
  assert.isString(value);
  return typeof value === "string" ? value : "";
};

/** Only the test token is a session, of a user who keeps their money in tenge. */
const layerAuth = Layer.succeed(
  Auth.Auth,
  Auth.Auth.of({
    handle: () => Effect.succeed(new Response(null, { status: 404 })),
    verify: () => Effect.die("The tools check no password"),
    tokenInfo: (sent) =>
      Effect.succeed(
        sent === token
          ? {
              user: {
                id: "tester",
                email: "tester@example.invalid",
                currency: "KZT",
                countryCode: null,
              },
              clientId: undefined,
            }
          : undefined,
      ),
    tokenUser: (sent) =>
      Effect.succeed(
        sent === token
          ? { id: "tester", email: "tester@example.invalid", currency: "KZT", countryCode: null }
          : undefined,
      ),
    tokenClient: () => Effect.die("These tests have no OAuth client"),
    createUser: () => Effect.die("These tests sign nobody up"),
    setPassword: () => Effect.die("These tests change no password"),
    deleteUser: () => Effect.die("These tests delete no login"),
    forgetUsers: () => Effect.void,
    createToken: () => Effect.die("These tests issue no token"),
    userByEmail: () => Effect.die("These tests look nobody up"),
    createClient: () => Effect.die("These tests register no client"),
  }),
);

/** The server, served in-process, over a database of its own. */
export const layerServer = layerHttp.pipe(
  // The routes of the import need it; no test calls them, so its HttpClient is never used.
  Layer.provide(layerZenMoney),
  Layer.provideMerge(layerApi),
  Layer.provide(Layer.mergeAll(layerAuth, Suggest.layerTagSuggester)),
  Layer.provideMerge(NodeDatabase.layer),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig(publicUrl)),
  Layer.provideMerge(NodeServices.layer),
);

const shared = [
  ["instrument", 643, { title: "Test rouble", shortTitle: "RUB", symbol: "R", rate: 1 }],
  ["instrument", 398, { title: "Test tenge", shortTitle: "KZT", symbol: "T", rate: 0.2 }],
  ["instrument", 840, { title: "Test dollar", shortTitle: "USD", symbol: "$", rate: 90 }],
  [
    "company",
    9001,
    {
      title: "Alpha Test Bank",
      fullTitle: "Alpha Test Bank JSC",
      countryCode: "KZ",
      deleted: false,
    },
  ],
  [
    "company",
    9002,
    { title: "Beta Savings Bank", fullTitle: null, countryCode: "RU", deleted: false },
  ],
  [
    "company",
    9003,
    { title: "Gamma Closed Bank", fullTitle: null, countryCode: "KZ", deleted: true },
  ],
] as const;

const initialize = (version: string) =>
  JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: version,
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    },
  });

/** Seeds the dictionary and opens an MCP session. */
export const client = Effect.gen(function* () {
  yield* TestClock.setTime(Date.UTC(2026, 2, 15, 12));
  const documents = yield* Documents.Documents;
  const db = yield* Database.Database;
  const sync = yield* Sync.Sync;
  for (const [kind, id, fields] of shared) {
    const document = JSON.stringify({ id, ...fields, www: null, country: null, changed: 1 });
    yield* documents.put(Documents.shared, kind, String(id), 1, document);
  }
  yield* db.insert(rates).values([
    { instrument: 840, date: "2026-01-01", rate: "90" },
    { instrument: 398, date: "2026-01-01", rate: "0.2" },
    { instrument: 840, date: "2026-03-01", rate: "100" },
  ]);
  yield* db
    .insert(authUsers)
    .values({ id: "tester", name: "Tester", email: "tester@example.invalid" });

  /** Sends a request to /mcp; a header set to "" is left out. */
  const send = Effect.fnUntraced(function* (
    method: HttpMethod.HttpMethod,
    body: string | undefined,
    headers: Readonly<Record<string, string>> = {},
  ) {
    const all = {
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${token}`,
      ...headers,
    };
    const request = HttpClientRequest.make(method)("/mcp", {
      headers: Object.fromEntries(Object.entries(all).filter(([, value]) => value !== "")),
    });
    const response = yield* HttpClient.execute(
      body === undefined
        ? request
        : HttpClientRequest.bodyUint8Array(
            request,
            new TextEncoder().encode(body),
            "application/json",
          ),
    );
    return { status: response.status, headers: response.headers, text: yield* response.text };
  });

  const opened = yield* send("POST", initialize("2025-06-18"));
  assert.strictEqual(opened.status, 200, opened.text);
  const session = opened.headers["mcp-session-id"] ?? "";

  /** POSTs a body within the session. */
  const post = (body: string, headers: Readonly<Record<string, string>> = {}) =>
    send("POST", body, { "mcp-session-id": session, ...headers });

  /** Sends one request and returns the decoded response. */
  const rpc = Effect.fnUntraced(function* (method: string, params?: unknown) {
    const response = yield* post(JSON.stringify({ jsonrpc: "2.0", id: 7, method, params }));
    assert.strictEqual(response.status, 200, `${method}: ${response.text}`);
    return members(JSON.parse(response.text));
  });

  /** Runs a tool: its result, or the text of its refusal. */
  const call = Effect.fnUntraced(function* (name: string, args: unknown) {
    const response = yield* rpc("tools/call", { name, arguments: args });
    assert.isUndefined(response["error"], `${name}: protocol error`);
    const result = members(response["result"]);
    const content = text(members(list(result["content"])[0])["text"]);
    if (result["isError"] === true) {
      return { result: undefined, error: content };
    }
    assert.isUndefined(result["structuredContent"], `${name}: the result is sent once`);
    return { result: members(JSON.parse(content)), error: "" };
  });

  /** Runs a tool that must succeed. */
  const ok = Effect.fnUntraced(function* (name: string, args: unknown) {
    const { result, error } = yield* call(name, args);
    assert.strictEqual(error, "", name);
    return result ?? {};
  });

  /** Runs a tool that must refuse with a message containing `wanted`. */
  const bad = Effect.fnUntraced(function* (name: string, args: unknown, wanted: string) {
    const { error } = yield* call(name, args);
    assert.include(error, wanted, name);
  });

  /** The stored documents of a kind, as the diff protocol holds them. */
  const stored = Effect.fnUntraced(function* (kind: string) {
    const rows = yield* documents.ofKinds(user, [kind]);
    return rows.map((row) => members(JSON.parse(row.data)));
  });

  return {
    send,
    session,
    post,
    rpc,
    call,
    ok,
    bad,
    stored,
    /** Writes objects the way a diff client would. */
    push: (payload: Readonly<Record<string, ReadonlyArray<unknown>>>) => sync.push(user, payload),
    /** The sync engine's balance of an account. */
    balance: (id: string) =>
      Effect.map(
        stored("account"),
        (accounts) => accounts.find((a) => a["id"] === id)?.["balance"],
      ),
    /** The id of a category by its name. */
    category: Effect.fnUntraced(function* (name: string) {
      const categories = data(yield* ok("list_categories", {})).map(members);
      return text(categories.find((category) => category["name"] === name)?.["id"]);
    }),
    /** Creates one account and returns its id. */
    account: Effect.fnUntraced(function* (requestId: string, account: Json.Members) {
      const created = yield* ok("upsert_accounts", { requestId, accounts: [account] });
      return text(results(created)[0]?.["id"]);
    }),
    /** A card with 1000 KZT and a wallet with 50 USD. */
    fixture: Effect.gen(function* () {
      const created = results(
        yield* ok("upsert_accounts", {
          requestId: request1,
          accounts: [
            { name: "Card", type: "card", instrument: "KZT", openingAmount: 1000 },
            { name: "Wallet", type: "cash", instrument: "USD", openingAmount: 50 },
          ],
        }),
      );
      return { card: text(created[0]?.["id"]), wallet: text(created[1]?.["id"]) };
    }),
  };
});

export type Client = Effect.Success<typeof client>;
