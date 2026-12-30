import type { DurableObjectState } from "@cloudflare/workers-types";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";

import { layerRoutes, layerApi, layerZenMoney } from "./api.ts";
import * as Auth from "./auth/Auth.ts";
import * as ClientMetadata from "./auth/ClientMetadata.ts";
import * as ServerConfig from "./config.ts";
import * as Dictionary from "./dictionary/Dictionary.ts";
import * as DurableDatabase from "./persistence/DurableDatabase.ts";
import * as Rates from "./rates/Rates.ts";
import * as Suggest from "./suggest/Suggest.ts";
import * as Documents from "./sync/Documents.ts";

interface Env {
  LEDGER: { getByName(name: string): { fetch(request: Request): Promise<Response> } };
  AQMONEY_AUTH_SECRET: string;
  AQMONEY_PUBLIC_URL: string;
  AQMONEY_WEB_ORIGINS: string;
  AQMONEY_SIGN_UP: string;
}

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
    layerRoutes.pipe(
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

const cronOrigin = "https://rates.internal";

// One transactional store for sessions, membership, private accounts and the diff cursor.
export class Ledger {
  private readonly app;
  private readonly refresh;
  constructor(state: DurableObjectState, env: Env) {
    const db = DurableDatabase.layer(state.storage);
    this.app = application(env, db);
    this.refresh = Effect.gen(function* () {
      const dictionary = yield* Dictionary.Dictionary;
      yield* dictionary.seedIfEmpty;
      const rates = yield* Rates.Rates;
      return yield* rates.refresh;
    }).pipe(
      Effect.provide(Rates.layer),
      Effect.provide(FetchHttpClient.layer),
      Effect.provide(Dictionary.layer),
      Effect.provide(Documents.layer),
      Effect.provide(db),
    );
  }
  async fetch(request: Request) {
    if (new URL(request.url).origin === cronOrigin) {
      await Effect.runPromise(this.refresh);
      return new Response(null, { status: 204 });
    }
    return this.app.handler(request);
  }
}

export default {
  fetch(request: Request, env: Env) {
    if (new URL(request.url).origin !== env.AQMONEY_PUBLIC_URL) {
      return new Response(null, { status: 404 });
    }
    return env.LEDGER.getByName("primary").fetch(request);
  },
  async scheduled(_event: unknown, env: Env) {
    await env.LEDGER.getByName("primary").fetch(new Request(cronOrigin));
  },
};
