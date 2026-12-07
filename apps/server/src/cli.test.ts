import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stdio from "effect/Stdio";
import * as Stream from "effect/Stream";
import { Command } from "effect/cli";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestConsole from "effect/testing/TestConsole";

import { cli } from "./cli.ts";
import * as ServerConfig from "./config.ts";
import { layerApp } from "./server.ts";
import { authorize, authorizeQuery, pkce, redirectUri } from "./oauth/testing.ts";
import { banksKey, layerConfig } from "./testing.ts";

/** A running server, its configuration, and an HttpClient that reaches it. */
const layerServer = layerApp.pipe(
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provideMerge(layerConfig("http://localhost")),
  Layer.provideMerge(NodeServices.layer),
);

/**
 * Runs the CLI on the running server's database, as an operator would beside `serve`, and
 * answers the last line it printed to standard output. `password` is what standard input holds.
 */
const run = Effect.fnUntraced(function* (args: ReadonlyArray<string>, password?: string) {
  const config = yield* ServerConfig.ServerConfig;
  return yield* Command.runWith(cli, { version: "0.0.0" })([...args, "--db", config.dbPath]).pipe(
    Effect.andThen(TestConsole.logLines),
    Effect.map((lines) => String(lines.at(-1))),
    Effect.provide(
      Layer.mergeAll(
        TestConsole.layer,
        Stdio.layerTest({
          stdin: password === undefined ? Stream.empty : Stream.encodeText(Stream.make(password)),
        }),
        ConfigProvider.layer(
          ConfigProvider.fromEnv({
            env: {
              AQMONEY_AUTH_SECRET: Redacted.value(config.authSecret),
              AQMONEY_ZENPLUGINS: config.zenPlugins,
              AQMONEY_BANKS_KEY: banksKey,
            },
          }),
        ),
      ),
    ),
  );
});

const Synced = Schema.Struct({
  user: Schema.Array(Schema.Struct({ email: Schema.String, countryCode: Schema.String })),
  account: Schema.Array(Schema.Struct({ type: Schema.String })),
});

const diff = (token: string) =>
  HttpClientRequest.post("/v8/diff/").pipe(
    HttpClientRequest.bearerToken(token),
    HttpClientRequest.bodyJsonUnsafe({ currentClientTimestamp: 0, serverTimestamp: 0 }),
    HttpClient.execute,
  );

// The ruble is the one currency a server without exchange rates has.
const createAlia = ["user", "create", "--email", "alia@example.com", "--name", "Alia"];

it.layer(layerServer)("cli", (it) => {
  it.effect("creates a user whose token syncs", () =>
    Effect.gen(function* () {
      const created = yield* run(
        [...createAlia, "--currency", "rub", "--country", "kz"],
        "a long test password\n",
      );
      assert.strictEqual(created, "Created the user alia@example.com.");

      // The email is matched as sign-in matches it, whatever its case.
      const token = yield* run(["token", "create", "--email", "Alia@example.com"]);
      const response = yield* diff(token);
      assert.strictEqual(response.status, 200);
      const synced = yield* HttpClientResponse.schemaBodyJson(Synced)(response);
      assert.deepStrictEqual(synced.user, [{ email: "alia@example.com", countryCode: "KZ" }]);
      assert.deepStrictEqual(synced.account, [{ type: "debt" }]);

      // Each token is a session of its own.
      const second = yield* run(["token", "create", "--email", "alia@example.com"]);
      assert.notStrictEqual(second, token);
      assert.strictEqual((yield* diff(second)).status, 200);
    }),
  );

  it.effect("refuses a second user with the same email", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        run([...createAlia, "--currency", "RUB"], "another long password\n"),
      );
      assert.deepInclude(failure, {
        _tag: "SignUpRefused",
        code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
      });
    }),
  );

  it.effect("refuses what the sign-up endpoint refuses", () =>
    Effect.gen(function* () {
      const create = ["user", "create", "--email", "timur@example.com", "--name", "Timur"];
      const short = yield* Effect.flip(run([...create, "--currency", "RUB"], "short\n"));
      assert.deepInclude(short, { _tag: "SignUpRefused", code: "PASSWORD_TOO_SHORT" });
      // No exchange rate is stored for the tenge here, so it has no instrument.
      const unavailable = yield* Effect.flip(
        run([...create, "--currency", "KZT"], "a long test password\n"),
      );
      assert.deepInclude(unavailable, { _tag: "SignUpRefused", code: "CURRENCY_UNAVAILABLE" });
      const missing = yield* Effect.flip(run([...create, "--currency", "RUB"]));
      assert.deepInclude(missing, { _tag: "PasswordMissing" });
    }),
  );

  it.effect("registers an OAuth client the running server knows", () =>
    Effect.gen(function* () {
      const create = ["client", "create", "--name", "App", "--redirect-uri", redirectUri];
      const printed = yield* run([...create, "--public"]);
      assert.match(printed, /^client_id: \S+$/);
      const started = yield* authorize(
        authorizeQuery(printed.slice("client_id: ".length), pkce().challenge),
      );
      assert.strictEqual(started.status, 302);
      assert.isTrue(started.location.startsWith("/oauth2/login?"));

      // A client that keeps a secret is told it, last.
      assert.match(yield* run(create), /^client_secret: \S+$/);
      const refused = yield* Effect.flip(
        run(["client", "create", "--name", "App", "--redirect-uri", "/relative"]),
      );
      assert.deepInclude(refused, { _tag: "ClientRefused" });
    }),
  );

  it.effect(
    "connects a bank for a user, syncs it and deletes the connection",
    () =>
      Effect.gen(function* () {
        const email = ["--email", "bank@example.com"];
        yield* run(
          ["user", "create", ...email, "--name", "Bank", "--currency", "RUB", "--country", "KZ"],
          "a long test password\n",
        );
        // Each plugin with the settings it requires; the last of the made-up checkout has none.
        assert.strictEqual(yield* run(["bank", "plugins"]), "nosybank\t");
        assert.strictEqual(yield* run(["bank", "plugins", "--check"]), "nosybank\t\tok");

        const connect = ["bank", "connect", ...email, "--plugin", "fakebank"];
        // A password is never a flag, and is asked for: here, as a line of standard input.
        const flagged = yield* Effect.flip(
          run([...connect, "--pref", "login=alice", "--pref", "password=secret"]),
        );
        assert.deepInclude(flagged, { _tag: "SecretInFlag", key: "password" });
        const missing = yield* Effect.flip(run([...connect, "--pref", "login=alice"]));
        assert.deepInclude(missing, { _tag: "PreferenceMissing", key: "password" });
        const unknown = yield* Effect.flip(run(["bank", "connect", ...email, "--plugin", "x"]));
        assert.deepInclude(unknown, { _tag: "UnknownPlugin" });
        // The ruble is the one currency this server has.
        const id = yield* run(
          [...connect, "--pref", "login=alice", "--pref", "currency=RUB"],
          "secret\n",
        );
        assert.match(id, /^[0-9a-f-]{36}$/);
        assert.strictEqual(
          yield* run(["bank", "list", ...email]),
          `${id}\tfakebank\tlast sync never`,
        );

        // The plugin asks for an SMS code: the next line of standard input.
        const sync = ["bank", "sync", ...email, "--id", id];
        assert.strictEqual(
          yield* run(sync, "1234\n"),
          "accounts: 2 new, 0 matched; transactions: 6 new, 0 updated, 0 duplicates, 1 skipped",
        );
        assert.strictEqual(
          yield* run(sync),
          "accounts: 0 new, 2 matched; transactions: 0 new, 1 updated, 5 duplicates, 1 skipped",
        );
        assert.match(yield* run(["bank", "list", ...email]), /\tlast sync \d{4}-/);

        // The running server's user has what was imported.
        const token = yield* run(["token", "create", ...email]);
        const synced = yield* HttpClientResponse.schemaBodyJson(Synced)(yield* diff(token));
        assert.sameMembers(
          synced.account.map(({ type }) => type),
          ["debt", "ccard", "checking"],
        );

        assert.strictEqual(
          yield* run(["bank", "delete", ...email, "--id", id]),
          `Deleted the connection ${id}.`,
        );
        const gone = yield* Effect.flip(run(sync));
        assert.deepInclude(gone, { _tag: "ConnectionNotFound" });
      }),
    { timeout: 60_000 },
  );

  it.effect("issues no token for an email nobody signed up with", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(run(["token", "create", "--email", "nobody@example.com"]));
      assert.deepInclude(failure, { _tag: "UserNotFound" });
    }),
  );
});
