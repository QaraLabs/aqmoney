// The transport: who may call, the handshake, and what the tools publish.
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { loadProbes } from "../testing.ts";
import { client, layerServer, list, members, publicUrl, text } from "./testing.ts";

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
    assert.strictEqual(members(unknown["error"])["code"], -32602);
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

it.effect("publishes ZenMoney's 24 tools", () =>
  Effect.gen(function* () {
    const mcp = yield* client;
    const tools = list(members((yield* mcp.rpc("tools/list"))["result"])["tools"]).map(members);
    assert.deepStrictEqual(
      tools.map((tool) => tool["name"]),
      [
        "get_user",
        "list_accounts",
        "get_account_balances",
        "list_categories",
        "list_transactions",
        "upsert_transactions",
        "delete_transactions",
        "upsert_accounts",
        "upsert_categories",
        "create_merchant",
        "search_merchants",
        "search_financial_institutions",
        "list_scheduled_transactions",
        "upsert_scheduled_transactions",
        "delete_scheduled_transactions",
        "get_monthly_report",
        "upsert_monthly_report_budgets",
        "get_instrument_rates",
        "search_help",
        "get_transaction_receipts",
        "list_financial_context_items",
        "upsert_financial_context_items",
        "delete_financial_context_items",
        "get_goal_progress",
      ],
    );
    const properties = (schema: unknown) => members(members(schema)["properties"]);
    for (const tool of tools) {
      const name = text(tool["name"]);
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
    assert.strictEqual(hints("delete_transactions")["destructiveHint"], true);
    // The schema is ZenMoney's as it is, not one derived from ours.
    const transaction = members(
      properties(tool("upsert_transactions")["inputSchema"])["transactions"],
    );
    const side = members(properties(transaction["items"])["income"]);
    assert.deepStrictEqual(side["required"], ["amount"]);
    assert.deepStrictEqual(properties(side)["amount"], {
      type: "number",
      minimum: 0.01,
      maximum: 999999999999999,
      description: "Rounded to 4 decimals, ties away from zero",
    });
  }).pipe(Effect.provide(layerServer)),
);
