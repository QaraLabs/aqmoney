// The transport: who may call, the handshake, and what the tools publish.
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { loadProbes } from "../testing.ts";
import {
  client,
  data,
  layerServer,
  list,
  members,
  missing,
  publicUrl,
  request2,
  request3,
  results,
  text,
} from "./testing.ts";

import type * as Json from "../json/Json.ts";

const ping = '{"jsonrpc":"2.0","id":1,"method":"ping"}';

it.effect("refuses a request without a live token the way ZenMoney does", () =>
  Effect.gen(function* () {
    const mcp = yield* client;
    const probes = yield* loadProbes((file) => file.includes("-mcp-"));
    assert.deepStrictEqual(
      probes.map((probe) => probe.file),
      ["229-mcp-noauth.json", "230-mcp-init.json"],
    );
    for (const probe of probes) {
      // ZenMoney refused its own diff token in 230 for a reason that is not known. Here a live
      // token is let in, so the recording is replayed with a token that is not one.
      const authorization = probe.auth === "none" ? "" : "Bearer not-a-token";
      const response = yield* mcp.send("POST", JSON.stringify(probe.body), { authorization });
      assert.strictEqual(response.status, probe.status, probe.file);
      assert.strictEqual(
        response.headers["www-authenticate"],
        probe.headers["WWW-Authenticate"]?.replaceAll("https://api.zenmoney.app", publicUrl),
        probe.file,
      );
      assert.strictEqual(response.text, "", probe.file);
      assert.strictEqual(response.headers["content-length"], "0", probe.file);
      assert.isUndefined(response.headers["content-type"], probe.file);
    }
  }).pipe(Effect.provide(layerServer)),
);

it.effect("shakes hands and answers the protocol's own requests", () =>
  Effect.gen(function* () {
    const mcp = yield* client;
    const initialize = (protocolVersion: string) =>
      Effect.map(
        mcp.send(
          "POST",
          JSON.stringify({
            jsonrpc: "2.0",
            id: 7,
            method: "initialize",
            params: { protocolVersion, capabilities: {}, clientInfo: { name: "t", version: "1" } },
          }),
        ),
        (response) => members(members(JSON.parse(response.text))["result"]),
      );
    const answer = yield* initialize("2025-06-18");
    assert.strictEqual(answer["protocolVersion"], "2025-06-18");
    assert.isDefined(members(answer["capabilities"])["tools"]);
    assert.strictEqual(members(answer["serverInfo"])["name"], "aqmoney");
    assert.include(text(answer["instructions"]), "list_financial_context_items");
    // A version nobody knows is answered with the newest one.
    assert.strictEqual((yield* initialize("1999-01-01"))["protocolVersion"], "2025-11-25");

    const note = yield* mcp.post('{"jsonrpc":"2.0","method":"notifications/initialized"}');
    assert.strictEqual(note.status, 202);
    assert.strictEqual(note.text, "");
    assert.isDefined((yield* mcp.rpc("ping"))["result"]);
    const unknown = yield* mcp.rpc("tools/call", { name: "no_such_tool", arguments: {} });
    assert.strictEqual(members(unknown["error"])["code"], -32_602);
    assert.include((yield* mcp.post('{"jsonrpc":')).text, "-32700");
    assert.include((yield* mcp.post('{"jsonrpc":"1.0","id":1,"method":"ping"}')).text, "-32600");

    // A browser may call only from the server's own origin.
    assert.strictEqual((yield* mcp.post(ping, { origin: "https://evil.example" })).status, 403);
    assert.strictEqual((yield* mcp.post(ping, { origin: publicUrl })).status, 200);
    const stale = yield* mcp.post(ping, { "mcp-protocol-version": "1999-01-01" });
    assert.strictEqual(stale.status, 400);
    // A request outside a session is refused, and there is no stream to open.
    assert.strictEqual((yield* mcp.send("POST", ping)).status, 400);
    assert.strictEqual((yield* mcp.send("GET", undefined)).status, 405);
  }).pipe(Effect.provide(layerServer)),
);

const modernVersion = "2026-07-28";

const modernBody = (method: string, params: Json.Members) =>
  JSON.stringify({
    jsonrpc: "2.0",
    id: 7,
    method,
    params: {
      ...params,
      _meta: {
        "io.modelcontextprotocol/protocolVersion": modernVersion,
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    },
  });

it.effect("serves discovery and a stable private catalog without opening a session", () =>
  Effect.gen(function* () {
    const mcp = yield* client;
    const headers = { "mcp-protocol-version": modernVersion, "mcp-method": "server/discover" };
    const body = modernBody("server/discover", {});
    const discovered = yield* mcp.send("POST", body, headers);
    assert.strictEqual(discovered.status, 200, discovered.text);
    assert.isUndefined(discovered.headers["mcp-session-id"]);
    const result = members(members(JSON.parse(discovered.text))["result"]);
    assert.strictEqual(result["resultType"], "complete");
    assert.isDefined(members(result["capabilities"])["tools"]);
    assert.sameMembers(
      [...list(result["supportedVersions"])],
      [modernVersion, "2025-11-25", "2025-06-18", "2025-03-26"],
    );

    const listed = yield* mcp.send("POST", modernBody("tools/list", {}), {
      ...headers,
      "mcp-method": "tools/list",
    });
    assert.strictEqual(listed.status, 200, listed.text);
    const catalog = members(members(JSON.parse(listed.text))["result"]);
    assert.strictEqual(catalog["ttlMs"], 60_000);
    assert.strictEqual(catalog["cacheScope"], "private");
    const legacy = members((yield* mcp.rpc("tools/list"))["result"]);
    assert.isUndefined(legacy["ttlMs"]);
    assert.deepStrictEqual(catalog["tools"], legacy["tools"]);

    const mismatch = yield* mcp.send("POST", body, { ...headers, "mcp-method": "ping" });
    assert.strictEqual(mismatch.status, 400);
    assert.strictEqual(members(members(JSON.parse(mismatch.text))["error"])["code"], -32_020);
    const denied = yield* mcp.send("POST", body, { ...headers, authorization: "" });
    assert.strictEqual(denied.status, 401);
    assert.include(
      denied.headers["www-authenticate"] ?? "",
      "/.well-known/oauth-protected-resource/mcp",
    );
  }).pipe(Effect.provide(layerServer)),
);

it.effect("keeps stateless writes atomic and retryable and pages transactions compactly", () =>
  Effect.gen(function* () {
    const mcp = yield* client;
    const { card } = yield* mcp.fixture;
    const call = Effect.fnUntraced(function* (name: string, args: unknown) {
      const response = yield* mcp.send(
        "POST",
        modernBody("tools/call", { name, arguments: args }),
        { "mcp-protocol-version": modernVersion, "mcp-method": "tools/call", "mcp-name": name },
      );
      assert.strictEqual(response.status, 200, response.text);
      assert.isUndefined(response.headers["mcp-session-id"]);
      const result = members(members(JSON.parse(response.text))["result"]);
      assert.strictEqual(result["resultType"], "complete");
      assert.isUndefined(result["structuredContent"]);
      const content = list(result["content"]);
      assert.lengthOf(content, 1);
      const body = text(members(content[0])["text"]);
      return { result, body };
    });
    const transaction = { date: "2026-03-15", expense: { amount: 1.2345, accountId: card } };
    const refused = yield* call("upsert_transactions", {
      requestId: request2,
      transactions: [transaction, { id: missing, comment: "x" }],
    });
    assert.isTrue(refused.result["isError"]);
    assert.lengthOf(yield* mcp.stored("transaction"), 0);

    const batch = {
      requestId: request3,
      transactions: Array.from({ length: 31 }, () => transaction),
    };
    const created = yield* call("upsert_transactions", batch);
    assert.include(created.body, '"amount":1.2345');
    const retry = yield* call("upsert_transactions", batch);
    const retried = results(members(JSON.parse(retry.body)));
    assert.lengthOf(retried, 31);
    assert.isTrue(retried.every((row) => row["status"] === "already_exists"));

    const first = members(JSON.parse((yield* call("list_transactions", {})).body));
    assert.lengthOf(data(first), 20);
    assert.isUndefined(first["references"]);
    const second = members(
      JSON.parse(
        (yield* call("list_transactions", {
          cursor: text(first["nextCursor"]),
          includeReferences: true,
          fields: ["date"],
        })).body,
      ),
    );
    assert.lengthOf(data(second), 11);
    assert.isUndefined(second["nextCursor"]);
    assert.hasAllKeys(members(data(second)[0]), ["id", "date"]);
    assert.strictEqual(
      members(members(members(second["references"])["accounts"])[card])["name"],
      "Card",
    );
    const legacy = yield* mcp.ok("list_transactions", {});
    assert.lengthOf(data(legacy), 30);
    assert.isDefined(legacy["references"]);

    const mismatch = yield* mcp.send(
      "POST",
      modernBody("tools/call", {
        name: "list_transactions",
        arguments: {},
      }),
      {
        "mcp-protocol-version": modernVersion,
        "mcp-method": "tools/call",
        "mcp-name": "get_user",
      },
    );
    assert.strictEqual(mismatch.status, 400);
    assert.strictEqual(members(members(JSON.parse(mismatch.text))["error"])["code"], -32_020);
  }).pipe(Effect.provide(layerServer)),
);

const properties = (schema: unknown) => members(members(schema)["properties"]);

it.effect("publishes its tools", () =>
  Effect.gen(function* () {
    const mcp = yield* client;
    const tools = list(members((yield* mcp.rpc("tools/list"))["result"])["tools"]).map(members);
    assert.deepStrictEqual(
      tools.map((tool) => tool["name"]),
      [
        "get_user",
        "update_user",
        "list_accounts",
        "get_account_balances",
        "list_categories",
        "list_transactions",
        "upsert_transactions",
        "upsert_accounts",
        "upsert_categories",
        "upsert_merchant",
        "search_merchants",
        "search_financial_institutions",
        "list_scheduled_transactions",
        "upsert_scheduled_transactions",
        "get_monthly_report",
        "upsert_monthly_report_budgets",
        "get_instrument_rates",
        "get_transaction_receipts",
        "list_financial_context_items",
        "upsert_financial_context_items",
        "get_goal_progress",
        "delete",
      ],
    );
    for (const tool of tools) {
      const name = text(tool["name"]);
      assert.notStrictEqual(text(tool["title"]), "", name);
      assert.notStrictEqual(text(tool["description"]), "", name);
      const schema = members(tool["inputSchema"]);
      assert.strictEqual(schema["type"], "object", name);
      assert.strictEqual(schema["additionalProperties"], false, name);
      for (const required of list(schema["required"])) {
        assert.isDefined(properties(schema)[text(required)], name);
      }
      assert.strictEqual(members(tool["annotations"])["openWorldHint"], false, name);
    }
    const tool = (name: string) => members(tools.find((each) => each["name"] === name));
    const hints = (name: string) => members(tool(name)["annotations"]);
    assert.strictEqual(hints("list_transactions")["readOnlyHint"], true);
    assert.strictEqual(hints("upsert_transactions")["readOnlyHint"], false);
    assert.strictEqual(hints("delete")["destructiveHint"], true);
    // The schema is the catalog's as it is, not one derived from ours.
    const transaction = members(
      properties(tool("upsert_transactions")["inputSchema"])["transactions"],
    );
    const side = members(properties(transaction["items"])["income"]);
    assert.deepStrictEqual(side["required"], ["amount"]);
    assert.deepStrictEqual(properties(side)["amount"], { type: "number", minimum: 0.01 });
  }).pipe(Effect.provide(layerServer)),
);
