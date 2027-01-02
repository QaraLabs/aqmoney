// The protocol surface: catalog, compact 2026 paging, and atomic writes. The handshake is tested over HTTP
// (apps/server/src/mcp/http.test.ts).
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as McpProtocol from "effect/ai/McpProtocol";

import {
  client,
  data,
  list,
  makeClient,
  members,
  missing,
  request2,
  request3,
  results,
  text,
} from "./testing.ts";

const properties = (schema: unknown) => members(members(schema)["properties"]);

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
