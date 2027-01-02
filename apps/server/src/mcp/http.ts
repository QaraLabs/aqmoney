// `/mcp`: the tools of packages/mcp, for an AI assistant that speaks MCP over HTTP. Its requests carry the reader's
// account key, and nothing else opens an account: so this server can read one for as long as it answers such a request,
// and then lets go of it. None of that is stored or logged. The account is reached as an app reaches it, by the server's
// own routes, which know nothing of this.
import { OpenAccount } from "@aqmoney/engine/account/OpenAccount.ts";
import { readAccountKey } from "@aqmoney/engine/vault/accountKey.ts";
import { Api, ApiError } from "@aqmoney/engine/vault/api.ts";
import type { ApiOptions } from "@aqmoney/engine/vault/api.ts";
import * as Mcp from "@aqmoney/mcp/Mcp.ts";
import * as Rates from "@aqmoney/mcp/Rates.ts";
import { describeRefreshError } from "@aqmoney/mcp/errors.ts";
import {
  cacheHints,
  CallRefused,
  instructions,
  layerTools,
  protocols,
  serverName,
} from "@aqmoney/mcp/server.ts";
import * as ByteSize from "effect/ByteSize";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as Semaphore from "effect/Semaphore";
import * as McpServer from "effect/ai/McpServer";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import packageJson from "../../package.json" with { type: "json" };

export const path = "/mcp";

/** Where the accounts are: this server, as its own client. */
export interface Accounts extends ApiOptions {
  readonly server: string;
}

/** The account that a request's key opens. */
class CurrentAccount extends Context.Service<CurrentAccount, Api>()(
  "aqmoney/server/mcp/CurrentAccount",
) {}

/** The key as the reader copied it, its server's address included, with or without the word before it. */
export const keyOf = (authorization = "") =>
  readAccountKey(authorization.replace(/^\s*bearer\s/i, "").replace(/@.*$/s, ""));

export const unauthorized = { status: 401, headers: { "WWW-Authenticate": "Bearer" } } as const;

/** A request carries one message or a small batch of them, never a file. */
const maxBody = ByteSize.mebibytes(4);

const layerAuthentication = ({ server, ...options }: Accounts) =>
  HttpRouter.middleware<{ provides: CurrentAccount }>()(
    Effect.succeed((handler) =>
      Effect.gen(function* () {
        const { headers } = yield* HttpServerRequest.HttpServerRequest;
        const key = keyOf(headers["authorization"]);
        if (key === undefined) {
          return HttpServerResponse.empty(unauthorized);
        }
        const api = new Api(server, key, options);
        const known = yield* Effect.result(
          Effect.tryPromise({ try: () => api.open(), catch: (error) => error }),
        );
        if (Result.isFailure(known)) {
          const { failure } = known;
          const status = failure instanceof ApiError ? failure.status : 503;
          return HttpServerResponse.empty(status === 401 ? unauthorized : { status });
        }
        return yield* handler.pipe(
          Effect.provideService(CurrentAccount, api),
          Effect.provideService(HttpIncomingMessage.MaxBodySize, maxBody),
        );
      }),
    ),
  ).layer;

/** Opens the account for one call. What the call changed is sealed and kept before it answers. */
const layerCalls = Layer.unwrap(
  Effect.gen(function* () {
    const rates = yield* Rates.Rates;
    // one at a time: each has a whole account in memory, and a Durable Object has 128 MB of that
    const turn = Semaphore.makeUnsafe(1);
    return layerTools((name, args, compact) =>
      turn.withPermit(
        Effect.scoped(
          Effect.gen(function* () {
            const api = yield* CurrentAccount;
            const account = yield* Effect.acquireRelease(
              Effect.tryPromise({
                try: () => OpenAccount.signIn(api),
                catch: (error) => new CallRefused({ message: describeRefreshError(error) }),
              }),
              (opened) => Effect.promise(() => opened.close()),
            );
            const result = yield* Mcp.Mcp.pipe(
              Effect.flatMap((mcp) =>
                account.withClock(mcp.call(account.caller, name, args, compact)),
              ),
              Effect.provide(
                Mcp.layer.pipe(
                  Layer.provide(account.layer),
                  Layer.provide(Layer.succeed(Rates.Rates, rates)),
                ),
              ),
            );
            if (!result.isError) {
              yield* Effect.ignore(Effect.tryPromise(() => account.compact()));
            }
            return result;
          }),
        ),
      ),
    );
  }),
);

/**
 * `POST /mcp`. Sessions are kept in memory: a client of a restarted server initialises again. No browser may call it,
 * which guards against DNS rebinding.
 */
export const layerRoutes = (accounts: Accounts) =>
  McpServer.layerHttp({
    name: serverName,
    version: packageJson.version,
    instructions,
    path,
    protocols,
    cacheHints,
    allowSubscriptions: false,
    registrations: layerCalls.pipe(
      Layer.provide(Rates.layerFromServer(accounts.server, { ...accounts })),
    ),
  }).pipe(Layer.provide(layerAuthentication(accounts)));
