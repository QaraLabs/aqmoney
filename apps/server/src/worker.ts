import { loginId } from "@aqmoney/engine/vault/api.ts";
import type { DurableObjectState } from "@cloudflare/workers-types";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import { layerApi, layerRoutes } from "./api.ts";
import * as ServerConfig from "./config.ts";
import * as Dictionary from "./dictionary/Dictionary.ts";
import * as McpHttp from "./mcp/http.ts";
import * as DurableDatabase from "./persistence/DurableDatabase.ts";
import * as Rates from "./rates/Rates.ts";
import { handleEdge } from "./workerEdge.ts";

interface Objects {
  getByName(name: string): { fetch(request: Request): Promise<Response> };
}
interface Env {
  LEDGER: Objects;
  ASSISTANTS: Objects;
  AQMONEY_AUTH_SECRET?: string;
  AQMONEY_WEB_ORIGINS: string;
  AQMONEY_SIGN_UP: string;
}

const CronPayload = Schema.fromJsonString(
  Schema.Struct({
    date: Schema.String,
    rates: Schema.Array(Schema.Tuple([Schema.String, Schema.String])),
  }),
);
const decodeCronPayload = Schema.decodeUnknownEffect(CronPayload);

const cronOrigin = "https://rates.internal";
const cronPath = "/__internal/rates";

/**
 * For `scheduled()` alone: nobody else reaches it, for `handleEdge` answers it with 404 and it wants the origin that only
 * `scheduled()` uses. It is a route so that the rates go through the one `Dictionary`, which remembers what it published.
 */
const layerInternalRatesRoute = HttpRouter.add(
  "POST",
  cronPath,
  Effect.fnUntraced(function* (request) {
    if (new URL(request.originalUrl).origin !== cronOrigin) {
      return HttpServerResponse.empty({ status: 404 });
    }
    const { date, rates } = yield* decodeCronPayload(yield* request.text);
    const dictionary = yield* Dictionary.Dictionary;
    yield* dictionary.storeRates(date, new Map(rates));
    return HttpServerResponse.empty({ status: 204 });
  }),
);

function application(env: Env, db: ReturnType<typeof DurableDatabase.layer>) {
  const config = Layer.succeed(ServerConfig.ServerConfig, {
    host: "",
    port: 0,
    dbPath: "",
    webOrigins: env.AQMONEY_WEB_ORIGINS.split(","),
    oldSecret: Option.map(Option.fromNullishOr(env.AQMONEY_AUTH_SECRET), (secret) =>
      Redacted.make(secret),
    ),
    signUp: env.AQMONEY_SIGN_UP === "true",
    rateBurst: 120,
    rateEvery: Duration.millis(500),
    ratesEvery: Duration.zero,
    ipHeader: Option.some("cf-connecting-ip"),
  });
  return HttpRouter.toWebHandler(
    Layer.merge(layerInternalRatesRoute, layerRoutes).pipe(
      Layer.provide(Dictionary.layerSeed),
      Layer.provideMerge(layerApi),
      Layer.provideMerge(db),
      Layer.provideMerge(config),
      Layer.provide(HttpServer.layerServices),
    ),
    { disableLogger: true },
  );
}

// One store for every account, so that a request changes all of an account or none of it.
export class Ledger {
  private readonly app;
  constructor(state: DurableObjectState, env: Env) {
    this.app = application(env, DurableDatabase.layer(state.storage));
  }
  async fetch(request: Request) {
    return this.app.handler(request);
  }
}

/**
 * One login's AI assistants (mcp/http.ts). It alone is ever given an account key, and reaches the accounts as an app does:
 * the object above, with everyone's, never sees one.
 */
export class Assistants {
  private readonly app;
  constructor(_state: DurableObjectState, env: Env) {
    const ledger = env.LEDGER.getByName("primary");
    this.app = HttpRouter.toWebHandler(
      McpHttp.layerRoutes({
        server: "https://accounts.internal",
        fetch: (input, init) => ledger.fetch(new Request(input, init)),
      }).pipe(Layer.provide(HttpServer.layerServices)),
      { disableLogger: true },
    );
  }
  async fetch(request: Request) {
    return this.app.handler(request);
  }
}

export default {
  fetch(request: Request, env: Env) {
    if (new URL(request.url).pathname === McpHttp.path) {
      const key = McpHttp.keyOf(request.headers.get("authorization") ?? "");
      return key === undefined
        ? new Response(null, McpHttp.unauthorized)
        : env.ASSISTANTS.getByName(loginId(key)).fetch(request);
    }
    return (
      handleEdge(request, { webOrigins: env.AQMONEY_WEB_ORIGINS.split(",") }) ??
      env.LEDGER.getByName("primary").fetch(request)
    );
  },
  async scheduled(_event: unknown, env: Env) {
    // Fetched out here: waiting up to 30 s for the sources must not keep the Durable Object awake.
    const { date, rates } = await Effect.runPromise(
      Rates.fetchPublished.pipe(Effect.provide(FetchHttpClient.layer)),
    );
    if (rates.size === 0) {
      return;
    }
    await env.LEDGER.getByName("primary").fetch(
      new Request(`${cronOrigin}${cronPath}`, {
        method: "POST",
        headers: { host: "rates.internal" },
        body: JSON.stringify({ date, rates: [...rates] }),
      }),
    );
  },
};
