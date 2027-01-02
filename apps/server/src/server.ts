import * as NodeHttp from "node:http";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";

import { layerApi, layerRoutes } from "./api.ts";
import * as ServerConfig from "./config.ts";
import * as Dictionary from "./dictionary/Dictionary.ts";
import * as McpHttp from "./mcp/http.ts";
import * as NodeDatabase from "./persistence/NodeDatabase.ts";
import * as Rates from "./rates/Rates.ts";
import * as ServerLogger from "./serverLogger.ts";

/** The route for AI assistants is a client of this same server: it reaches the accounts at the address this one has. */
const layerAssistants = Layer.unwrap(
  HttpServer.addressFormattedWith((address) =>
    Effect.succeed(
      McpHttp.layerRoutes({
        server: address.replace("0.0.0.0", "127.0.0.1").replace("[::]", "[::1]"),
      }),
    ),
  ),
);

/**
 * The whole server. Tests serve this in-process; `runServer` adds the listener. The router's log of requests stays off:
 * it prints addresses, and the ids in them.
 */
export const layerApp = HttpRouter.serve(Layer.merge(layerRoutes, layerAssistants), {
  disableLogger: true,
}).pipe(
  // The seed first, so the first rates meet a dictionary that is filled.
  Layer.provide(
    Rates.layerRefresh.pipe(Layer.provide(Rates.layer), Layer.provide(FetchHttpClient.layer)),
  ),
  Layer.provide(Dictionary.layerSeed),
  Layer.provide(layerApi),
  Layer.provide(NodeDatabase.layer),
);

/** What `rates fetch` works on: the same database, migrated and with its dictionary filled, and no listener. */
export const layerRates = Rates.layer.pipe(
  Layer.provide(FetchHttpClient.layer),
  Layer.provide(Dictionary.layerSeed),
  Layer.provideMerge(Dictionary.layer),
  Layer.provideMerge(NodeDatabase.layer),
);

const layerHttpServer = Layer.unwrap(
  Effect.gen(function* () {
    const { host, port } = yield* ServerConfig.ServerConfig;
    return NodeHttpServer.layer(NodeHttp.createServer, { host, port });
  }),
);

/** Runs until interrupted; needs ServerConfig. */
export const runServer = Layer.launch(
  layerApp.pipe(Layer.provide(layerHttpServer), Layer.provide(ServerLogger.layer)),
);
