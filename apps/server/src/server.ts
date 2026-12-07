import * as NodeHttp from "node:http";

import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";

import * as Auth from "./auth/Auth.ts";
import * as AuthHttp from "./auth/http.ts";
import * as ServerConfig from "./config.ts";
import * as Http from "./http.ts";
import * as Database from "./persistence/Database.ts";
import * as ServerLogger from "./serverLogger.ts";

const layerRoutes = Layer.mergeAll(Http.layerHealthRoute, AuthHttp.layerRoutes).pipe(
  Layer.provide(Http.layerCors),
);

const layerServices = Auth.layer.pipe(Layer.provideMerge(Database.layer));

/**
 * Every route over every service. Tests serve this in-process; `runServer` adds the listener.
 * The router's request log stays off: it prints URLs, and auth links carry tokens in theirs.
 */
export const layerApp = HttpRouter.serve(layerRoutes, { disableLogger: true }).pipe(
  Layer.provide(layerServices),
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
