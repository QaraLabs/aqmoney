import { sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpMiddleware from "effect/http/HttpMiddleware";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as ServerConfig from "./config.ts";
import * as ZenMoney from "./http/zenmoney.ts";
import * as Database from "./persistence/Database.ts";

/** For the container's health check and the deploy script: 200 while the database answers. */
export const layerHealthRoute = HttpRouter.add(
  "GET",
  "/health",
  Effect.gen(function* () {
    const db = yield* Database.Database;
    yield* db.run(sql`SELECT 1`);
    return HttpServerResponse.text("ok");
  }).pipe(Effect.orElseSucceed(() => HttpServerResponse.empty({ status: 503 }))),
);

/**
 * For our own routes: browsers may call them only from the web app, with a bearer token.
 * Provide it to those routes; the ZenMoney-compatible ones answer with ZenMoney's CORS instead.
 */
export const layerCors = Layer.unwrap(
  Effect.gen(function* () {
    const { webOrigins } = yield* ServerConfig.ServerConfig;
    return HttpRouter.middleware(
      HttpMiddleware.cors({
        allowedOrigins: webOrigins,
        allowedHeaders: ["authorization", "content-type", "if-none-match"],
        exposedHeaders: ["etag"],
        maxAge: ZenMoney.preflightMaxAge,
      }),
    ).layer;
  }),
);

/** ZenMoney's nginx answer for every path that has no route (probe 227). */
export const layerFallbackRoute = HttpRouter.add("*", "/*", Effect.sync(ZenMoney.notFound));
