// An AI assistant over HTTP: its requests open the account with the reader's key, and nothing of that stays here.
import { readFileSync } from "node:fs";

import { OpenAccount } from "@aqmoney/engine/account/OpenAccount.ts";
import type * as Json from "@aqmoney/engine/json/Json.ts";
import { newAccountKey, showAccountKey } from "@aqmoney/engine/vault/accountKey.ts";
import { Api } from "@aqmoney/engine/vault/api.ts";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpServer from "effect/http/HttpServer";

import * as ServerConfig from "../config.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
import { layerApp } from "../server.ts";
import { layerConfig } from "../testing.ts";

const layerServer = layerApp.pipe(
  Layer.provideMerge(NodeDatabase.layer),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provideMerge(layerConfig),
  Layer.provide(NodeServices.layer),
);

const Answer = Schema.Struct({
  result: Schema.optionalKey(
    Schema.Struct({
      tools: Schema.optionalKey(Schema.Array(Schema.Struct({ name: Schema.String }))),
      content: Schema.optionalKey(Schema.Array(Schema.Struct({ text: Schema.String }))),
      isError: Schema.optionalKey(Schema.Boolean),
    }),
  ),
});
const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Answer));

/** An assistant that was told `authorization`. It starts a session, or goes on with the one it is given. */
const assistant = (server: string, authorization?: string, session: string | null = null) => {
  const send = async (method: string, params: Json.Members = {}) => {
    const response = await fetch(`${server}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(authorization !== undefined && { authorization }),
        ...(session !== null && { "mcp-session-id": session }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    session ??= response.headers.get("mcp-session-id");
    return response;
  };
  const initialize = () =>
    send("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
  const ask = async (method: string, params: Json.Members = {}) => {
    const text = await (await send(method, params)).text();
    return decode(/^data: (.*)$/m.exec(text)?.[1] ?? text).result ?? {};
  };
  const call = async (name: string, args: Json.Members = {}) => {
    const { content = [], isError = false } = await ask("tools/call", { name, arguments: args });
    return { text: content.map(({ text }) => text).join("\n"), isError };
  };
  return { ask, call, initialize, send, session: () => session };
};

const serverUrl = HttpServer.addressFormattedWith((address) =>
  Effect.succeed(address.replace("0.0.0.0", "127.0.0.1")),
);

it.layer(layerServer)("an assistant", (it) => {
  it.effect("reads and writes the account whose key it was given", () =>
    Effect.gen(function* () {
      const server = yield* serverUrl;
      const { dbPath } = yield* ServerConfig.ServerConfig;
      yield* Effect.promise(async () => {
        const key = newAccountKey();
        const device = await OpenAccount.create(new Api(server, key));
        await device.start({ currency: 643, language: "en" });

        // as the reader copies it in the app, for a server of their own
        const own = assistant(server, `Bearer ${showAccountKey(key)}@money.example.com`);
        const hello = await own.initialize();
        assert.strictEqual(hello.status, 200);
        assert.include(await hello.text(), "list_financial_context_items");
        const { tools = [] } = await own.ask("tools/list");
        assert.include(
          tools.map(({ name }) => name),
          "upsert_transactions",
        );
        const made = await own.call("upsert_accounts", {
          requestId: "11111111-1111-4111-8111-111111111111",
          accounts: [{ name: "Shoebox", type: "cash", instrument: "RUB", openingAmount: 120 }],
        });
        assert.isFalse(made.isError, made.text);
        assert.include((await own.call("list_accounts")).text, "Shoebox");

        assert.include(
          await (await own.send("tools/call", { name: "no_such_tool" })).text(),
          "-32602",
        );

        // the app has it, and the database has no word of it
        await device.refresh();
        assert.include(JSON.stringify(device.copy()), "Shoebox");
        const bytes = [dbPath, `${dbPath}-wal`].map((path) => readFileSync(path, "latin1"));
        assert.notInclude(bytes.join(""), "Shoebox");
        assert.notInclude(bytes.join(""), showAccountKey(key));

        // a key that was replaced opens nothing
        await device.remove();
        assert.strictEqual((await own.initialize()).status, 401);
      });
    }),
  );

  it.effect("sees the account of its own key alone, in the session of another one too", () =>
    Effect.gen(function* () {
      const server = yield* serverUrl;
      yield* Effect.promise(async () => {
        const start = async (name: string) => {
          const key = newAccountKey();
          const device = await OpenAccount.create(new Api(server, key));
          await device.start({ currency: 643, language: "en" });
          const authorization = `Bearer ${showAccountKey(key)}`;
          const own = assistant(server, authorization);
          await own.initialize();
          const made = await own.call("upsert_accounts", {
            requestId: "11111111-1111-4111-8111-111111111111",
            accounts: [{ name, type: "cash", instrument: "RUB", openingAmount: 120 }],
          });
          assert.isFalse(made.isError, made.text);
          return { authorization, own };
        };
        const [first, second] = [await start("Shoebox"), await start("Teapot")];
        const session = first.own.session();
        assert.isNotNull(session);
        const other = assistant(server, second.authorization, session);
        const calls = [first.own, other, first.own, other].map((on) => on.call("list_accounts"));
        const names = (await Promise.all(calls)).map(
          ({ text }) => /Shoebox|Teapot/g.exec(text)?.[0],
        );
        assert.deepStrictEqual(names, ["Shoebox", "Teapot", "Shoebox", "Teapot"]);
      });
    }),
  );

  it.effect("is refused without a key that opens an account", () =>
    Effect.gen(function* () {
      const server = yield* serverUrl;
      yield* Effect.promise(async () => {
        const wrong = [
          undefined,
          "Bearer",
          "Bearer a-token",
          `Bearer ${showAccountKey(newAccountKey())}`,
        ];
        for (const authorization of wrong) {
          const answer = await assistant(server, authorization).initialize();
          assert.strictEqual(answer.status, 401, authorization);
          assert.strictEqual(answer.headers.get("www-authenticate"), "Bearer");
        }
      });
    }),
  );
});
