// Local MCP server over stdio for an end-to-end encrypted AqMoney account.
// Nothing but MCP goes to stdout; nothing of the account, the key or a request goes to stderr.
import process from "node:process";

import { OpenAccount } from "@aqmoney/engine/account/OpenAccount.ts";
import { Api } from "@aqmoney/engine/vault/api.ts";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeStdio from "@effect/platform-node/NodeStdio";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";

import packageJson from "../package.json" with { type: "json" };
import { DEFAULT_SERVER, loadConfig, StartupError } from "./config.ts";
import { describeRefreshError, describeStartupError } from "./errors.ts";
import * as Mcp from "./Mcp.ts";
import * as Rates from "./Rates.ts";
import { CallRefused, layerStdio } from "./server.ts";

const HELP = `Usage: aqmoney-mcp [--help] [--version]

Serves AqMoney's MCP tools over stdio for an end-to-end encrypted account.

Environment:
  AQMONEY_KEY       Account key (nine groups of four characters).
  AQMONEY_KEY_FILE  Path to a file holding the account key (must not be readable by other users).
  AQMONEY_SERVER    AqMoney server URL (default: ${DEFAULT_SERVER}).
`;

const runServer = Effect.scoped(
  Effect.gen(function* () {
    const { key, server } = yield* loadConfig();
    const account = yield* Effect.acquireRelease(
      Effect.tryPromise({
        try: () => OpenAccount.signIn(new Api(server, key)),
        catch: (error) => new StartupError({ message: describeStartupError(error) }),
      }),
      (openAccount) => Effect.promise(() => openAccount.close()).pipe(Effect.ignore),
    );
    const live = layerStdio({
      version: packageJson.version,
      caller: () => account.caller,
      beforeCall: Effect.tryPromise({
        try: () => account.refresh(),
        catch: (error) => new CallRefused({ message: describeRefreshError(error) }),
      }),
      afterCall: Effect.tryPromise(() => account.compact()).pipe(Effect.ignore),
      wrapCall: (effect) => account.withClock(effect),
    }).pipe(
      Layer.provide(Mcp.layer),
      Layer.provide(account.layer),
      Layer.provide(Rates.layerFromServer(server)),
      Layer.provide(NodeStdio.layer),
    );
    yield* Layer.launch(live);
  }),
).pipe(
  // Effect's default logger writes info/debug to stdout; disable logging completely on stdio.
  Effect.provide(Logger.layer([])),
  Effect.catchTag("StartupError", (error) =>
    Effect.sync(() => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    }),
  ),
);

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
  process.stdout.write(HELP);
} else if (args.length === 1 && (args[0] === "--version" || args[0] === "-v")) {
  process.stdout.write(`${packageJson.version}\n`);
} else if (args.length > 0) {
  process.stderr.write("Unknown arguments; run with --help.\n");
  process.exitCode = 1;
} else {
  NodeRuntime.runMain(runServer, { disableErrorReporting: true });
}
