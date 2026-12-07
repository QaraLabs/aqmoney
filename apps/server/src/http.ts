import { sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as ServerConfig from "./config.ts";
import * as Database from "./persistence/Database.ts";

/** For the container's health check and the deploy script: 200 while the database answers. */
export const layerHealthRoute = HttpRouter.add(
  "GET",
  "/health",
  Effect.gen(function* () {
    const db = yield* Database.Database;
    yield* db.run(sql`SELECT 1`);
    return HttpServerResponse.text("ok");
  }).pipe(Effect.catch(() => Effect.succeed(HttpServerResponse.empty({ status: 503 })))),
);

/** Browsers may call the server only from the web app, with its session cookie. */
export const layerCors = Layer.unwrap(
  Effect.gen(function* () {
    const { webOrigins } = yield* ServerConfig.ServerConfig;
    return HttpRouter.cors({
      allowedOrigins: webOrigins,
      allowedHeaders: ["authorization", "content-type"],
      credentials: true,
    });
  }),
);
