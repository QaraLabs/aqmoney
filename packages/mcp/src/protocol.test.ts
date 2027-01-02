// The protocol surface: handshake, catalog, compact 2026 paging, and atomic writes.
import type * as Json from "@aqmoney/engine/json/Json.ts";
import * as Suggest from "@aqmoney/engine/suggest/Suggest.ts";
import * as Documents from "@aqmoney/engine/sync/Documents.ts";
import * as Sync from "@aqmoney/engine/sync/Sync.ts";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Result from "effect/Result";
import * as Sink from "effect/Sink";
import * as Stdio from "effect/Stdio";
import * as Stream from "effect/Stream";
import * as McpProtocol from "effect/ai/McpProtocol";

import * as Mcp from "./Mcp.ts";
import * as Rates from "./Rates.ts";
import { layerStdio } from "./server.ts";
import {
  client,
  data,
  defaultRates,
  list,
  makeClient,
  members,
  missing,
  request2,
  request3,
  results,
  text,
  user,
} from "./testing.ts";

const properties = (schema: unknown) => members(members(schema)["properties"]);

const makeStdioConnection = () =>
  Effect.gen(function* () {
    const book = new Documents.Book();
    const toServer = yield* Queue.unbounded<Uint8Array>();
    const toClient = yield* Queue.unbounded<string>();
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let buffer = "";

    const stdioLayer = Layer.succeed(
      Stdio.Stdio,
      Stdio.make({
        args: Effect.succeed([]),
        stdinIsTerminal: Effect.succeed(false),
        stdoutIsTerminal: Effect.succeed(false),
        stderrIsTerminal: Effect.succeed(false),
        stdin: Stream.fromQueue(toServer),
        stdout: () =>
          Sink.forEach((chunk: Uint8Array | string) =>
            Effect.gen(function* () {
              buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
              for (;;) {
                const newline = buffer.indexOf("\n");
                if (newline === -1) {
                  break;
                }
                const line = buffer.slice(0, newline);
                buffer = buffer.slice(newline + 1);
                if (line.length > 0) {
                  yield* Queue.offer(toClient, line);
                }
              }
            }),
          ),
        stderr: () => Sink.drain,
      }),
    );

    const serverLayer = layerStdio({
      version: "0.1.0",
      caller: () => ({ user, space: user }),
    }).pipe(
      Layer.provide(stdioLayer),
      Layer.provide(Mcp.layer),
      Layer.provide(Sync.layer),
      Layer.provide(Suggest.layerTagSuggester),
      Layer.provide(Documents.layer(book, Documents.inMemory)),
      Layer.provide(Rates.layerInMemory(defaultRates)),
    );
    // Launch in its own fiber so `layerStdio`'s EOF shutdown interrupts that fiber, not the test.
    yield* Effect.forkScoped(Layer.launch(serverLayer));

    return {
      rpc: Effect.fnUntraced(function* (body: Json.Members) {
        yield* Queue.offer(toServer, encoder.encode(`${JSON.stringify(body)}\n`));
        return members(JSON.parse(yield* Queue.take(toClient)));
      }),
      notify: (body: Json.Members) =>
        Effect.asVoid(Queue.offer(toServer, encoder.encode(`${JSON.stringify(body)}\n`))),
    };
  });

it.effect("shakes hands and answers the protocol's own requests", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const conn = yield* makeStdioConnection();

      const init = yield* conn.rpc({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "t", version: "1" },
        },
      });
      const answer = members(init["result"]);
      assert.strictEqual(answer["protocolVersion"], "2025-06-18");
      assert.isDefined(members(answer["capabilities"])["tools"]);
      assert.strictEqual(members(answer["serverInfo"])["name"], "aqmoney");
      assert.include(text(answer["instructions"]), "list_financial_context_items");

      yield* conn.notify({ jsonrpc: "2.0", method: "notifications/initialized" });
      const pong = yield* conn.rpc({ jsonrpc: "2.0", id: 3, method: "ping" });
      assert.isDefined(pong["result"]);

      const unknownTool = yield* conn.rpc({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "no_such_tool", arguments: {} },
      });
      assert.strictEqual(members(unknownTool["error"])["code"], -32_602);

      // A fresh client offering an unknown version is answered with the newest stateful one.
      const fresh = yield* makeStdioConnection();
      const unknownVersion = yield* fresh.rpc({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "1999-01-01",
          capabilities: {},
          clientInfo: { name: "t", version: "1" },
        },
      });
      assert.strictEqual(members(unknownVersion["result"])["protocolVersion"], "2025-11-25");
    }),
  ),
);

it.effect("publishes a stable catalog across 2025 and 2026 revisions", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const legacy = yield* makeClient({ protocolVersion: "2025-06-18" });
      const modern = yield* legacy.connect(McpProtocol.v2026_07_28.protocolVersion);
      const legacyTools = (yield* legacy.wire.listTools()).tools;
      const modernTools = (yield* modern.listTools()).tools;
      assert.deepStrictEqual(modernTools, legacyTools);
    }),
  ),
);

it.effect("keeps writes atomic and retryable and pages transactions compactly on 2026-07-28", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const mcp = yield* makeClient({ protocolVersion: "2026-07-28" });
      const { card } = yield* mcp.fixture;
      const transaction = { date: "2026-03-15", expense: { amount: 1.2345, accountId: card } };
      const refused = yield* mcp.call("upsert_transactions", {
        requestId: request2,
        transactions: [transaction, { id: missing, comment: "x" }],
      });
      assert.notStrictEqual(refused.error, "");
      assert.lengthOf(yield* mcp.stored("transaction"), 0);

      const batch = {
        requestId: request3,
        transactions: Array.from({ length: 31 }, () => transaction),
      };
      const created = yield* mcp.call("upsert_transactions", batch);
      assert.strictEqual(created.error, "");
      assert.include(created.raw, '"amount":1.2345');
      const retry = yield* mcp.ok("upsert_transactions", batch);
      const retried = results(retry);
      assert.lengthOf(retried, 31);
      assert.isTrue(retried.every((row) => row["status"] === "already_exists"));

      const first = yield* mcp.ok("list_transactions", {});
      assert.lengthOf(data(first), 20);
      assert.isUndefined(first["references"]);
      const second = yield* mcp.ok("list_transactions", {
        cursor: text(first["nextCursor"]),
        includeReferences: true,
        fields: ["date"],
      });
      assert.lengthOf(data(second), 11);
      assert.isUndefined(second["nextCursor"]);
      assert.hasAllKeys(members(data(second)[0]), ["id", "date"]);
      assert.strictEqual(
        members(members(members(second["references"])["accounts"])[card])["name"],
        "Card",
      );

      // Legacy revision defaults to 30 and includes references.
      const legacy = yield* mcp.connect("2025-06-18");
      const legacyCall = yield* legacy.callTool({ name: "list_transactions", arguments: {} });
      const legacyBody = members(JSON.parse(text(members(list(legacyCall.content)[0])["text"])));
      assert.lengthOf(data(legacyBody), 30);
      assert.isDefined(legacyBody["references"]);

      // Unknown tool returns JSON-RPC -32602.
      const unknown = yield* Effect.result(
        mcp.wire.callTool({ name: "no_such_tool", arguments: {} }),
      );
      assert.isTrue(Result.isFailure(unknown));
      if (Result.isFailure(unknown) && "code" in unknown.failure) {
        assert.strictEqual(unknown.failure.code, -32_602);
      }
    }),
  ),
);

it.effect("publishes its tools", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const mcp = yield* client;
      const tools = (yield* mcp.wire.listTools()).tools.map((tool) => members(tool));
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
    }),
  ),
);

it.effect("swallows afterCall maintenance errors so committed writes still succeed", () =>
  Effect.scoped(
    Effect.gen(function* () {
      let calls = 0;
      const mcp = yield* makeClient({
        afterCall: Effect.suspend(() => {
          calls += 1;
          return Effect.fail(new Error("compaction failed"));
        }),
      });
      const created = yield* mcp.ok("upsert_accounts", {
        requestId: request2,
        accounts: [{ name: "Card", type: "card", instrument: "KZT", openingAmount: 100 }],
      });
      assert.strictEqual(results(created)[0]?.["status"], "created");
      assert.strictEqual(calls, 1);
    }),
  ),
);
