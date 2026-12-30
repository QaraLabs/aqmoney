import * as NodeHttp from "node:http";
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Auth from "./auth/Auth.ts";
import * as ClientMetadata from "./auth/ClientMetadata.ts";
import * as ServerConfig from "./config.ts";
import * as Dictionary from "./dictionary/Dictionary.ts";
import * as NodeDatabase from "./persistence/NodeDatabase.ts";
import * as Rates from "./rates/Rates.ts";
import * as ServerLogger from "./serverLogger.ts";
import * as Suggest from "./suggest/Suggest.ts";
import * as Documents from "./sync/Documents.ts";
import { layerApi, layerHttp, layerZenMoney } from "./api.ts";
export { layerApi, layerHttp, layerZenMoney } from "./api.ts";
/** The whole server. Tests serve this in-process; `runServer` adds the listener. */
export const layerApp = layerHttp.pipe(
  // The seed first, so the first rates meet a seeded dictionary and not an empty one.
  Layer.provide(
    Rates.layerRefresh.pipe(Layer.provide(Rates.layer), Layer.provide(FetchHttpClient.layer)),
  ),
  Layer.provide(Dictionary.layerSeed),
  Layer.provide(layerZenMoney.pipe(Layer.provide(FetchHttpClient.layer))),
  Layer.provide(layerApi),
  Layer.provide(
    Layer.mergeAll(Auth.layer.pipe(Layer.provide(ClientMetadata.layer)), Suggest.layerTagSuggester),
  ),
  Layer.provide(NodeDatabase.layer),
);

/**
 * What the commands other than `serve` work on: the same database, migrated and with its
 * dictionary seeded, and no listener.
 */
export const layerAdmin = Layer.mergeAll(
  Auth.layer.pipe(Layer.provide(ClientMetadata.layer)),
  Rates.layer.pipe(Layer.provide(FetchHttpClient.layer)),
).pipe(
  Layer.provide(Dictionary.layerSeed),
  Layer.provideMerge(Dictionary.layer),
  Layer.provideMerge(Documents.layer),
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
