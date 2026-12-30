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

import { layerRoutes, layerApi, layerZenMoney } from "./api.ts";
import * as Auth from "./auth/Auth.ts";
import * as ClientMetadata from "./auth/ClientMetadata.ts";
import * as ServerConfig from "./config.ts";
import * as Dictionary from "./dictionary/Dictionary.ts";
import * as DurableDatabase from "./persistence/DurableDatabase.ts";
import * as Rates from "./rates/Rates.ts";
import * as Suggest from "./suggest/Suggest.ts";
import { handleEdge } from "./workerEdge.ts";

interface Env {
  LEDGER: { getByName(name: string): { fetch(request: Request): Promise<Response> } };
  AQMONEY_AUTH_SECRET: string;
  AQMONEY_PUBLIC_URL: string;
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
 * Internal-only route for `scheduled()`. Unreachable from public traffic because `handleEdge`
 * answers `/__internal/rates` with 404 and this handler also requires the internal cron origin.
 * Running inside the same router shares `Documents` and `Dictionary` so writing updated
 * instruments immediately invalidates the shared `cleanFrom` cache.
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
    yield* dictionary.seedIfEmpty;
    yield* dictionary.storeRates(date, new Map(rates));
    return HttpServerResponse.empty({ status: 204 });
  }),
);

function application(env: Env, db: ReturnType<typeof DurableDatabase.layer>) {
  const config = Layer.succeed(ServerConfig.ServerConfig, {
    host: "",
    port: 0,
    dbPath: "",
    publicUrl: env.AQMONEY_PUBLIC_URL,
    webOrigins: env.AQMONEY_WEB_ORIGINS.split(","),
    authSecret: Redacted.make(env.AQMONEY_AUTH_SECRET),
    signUp: env.AQMONEY_SIGN_UP === "true",
    rateBurst: 120,
    rateEvery: Duration.millis(500),
    ratesEvery: Duration.zero,
    ipHeader: Option.some("cf-connecting-ip"),
  });
  // Only the public fetch binding. No service bindings, credentials or redirects.
  const metadata = Layer.succeed(ClientMetadata.ClientMetadata, {
    fetch: (input: string | Request | URL, init) => {
      const url = new URL(new Request(input).url);
      if (url.protocol !== "https:" || url.username || url.password || url.port) {
        throw new Error("Invalid metadata origin");
      }
      return fetch(url, { ...init, redirect: "manual" });
    },
  });
  return HttpRouter.toWebHandler(
    Layer.merge(layerInternalRatesRoute, layerRoutes).pipe(
      Layer.provide(Dictionary.layerSeed),
      Layer.provideMerge(layerZenMoney.pipe(Layer.provide(FetchHttpClient.layer))),
      Layer.provideMerge(layerApi),
      Layer.provideMerge(
        Layer.merge(Auth.layer.pipe(Layer.provide(metadata)), Suggest.layerTagSuggester),
      ),
      Layer.provideMerge(db),
      Layer.provideMerge(config),
      Layer.provide(HttpServer.layerServices),
    ),
    { disableLogger: true },
  );
}

// One transactional store for sessions, membership, private accounts and the diff cursor.
export class Ledger {
  private readonly app;
  constructor(state: DurableObjectState, env: Env) {
    this.app = application(env, DurableDatabase.layer(state.storage));
  }
  async fetch(request: Request) {
    return this.app.handler(request);
  }
}

export default {
  fetch(request: Request, env: Env) {
    const edge = handleEdge(request, {
      publicUrl: env.AQMONEY_PUBLIC_URL,
      webOrigins: env.AQMONEY_WEB_ORIGINS.split(","),
    });
    if (edge !== undefined) {
      return edge;
    }
    return env.LEDGER.getByName("primary").fetch(request);
  },
  async scheduled(_event: unknown, env: Env) {
    // Fetch external rate feeds in the stateless outer Worker so up to 30 s of upstream I/O wait
    // never keeps the Durable Object active or spends DO duration quota.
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
