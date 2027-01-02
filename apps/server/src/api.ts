import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Dictionary from "./dictionary/Dictionary.ts";
import * as DictionaryHttp from "./dictionary/http.ts";
import * as DocsHttp from "./docs/http.ts";
import * as Http from "./http.ts";
import * as AddressLimiter from "./limits/AddressLimiter.ts";
import * as RateLimiter from "./limits/RateLimiter.ts";
import * as Move from "./move/Move.ts";
import * as MoveHttp from "./move/http.ts";
import * as Receipts from "./receipts/Receipts.ts";
import * as Vaults from "./vaults/Vaults.ts";
import * as VaultsHttp from "./vaults/http.ts";

export const layerRoutes = Layer.mergeAll(
  Layer.mergeAll(
    Http.layerHealthRoute,
    VaultsHttp.layerRoutes,
    DictionaryHttp.layerRoutes,
    MoveHttp.layerRoutes,
  ).pipe(Layer.provide(Http.layerCors)),
  Http.layerOldSignInRoute,
  // The API reference, at / and /docs.
  DocsHttp.layerRoutes,
  HttpRouter.add("*", "/*", HttpServerResponse.empty({ status: 404 })),
);

/** The services behind the routes, over the database. */
export const layerApi = Layer.mergeAll(
  AddressLimiter.layer,
  RateLimiter.layer,
  Move.layer,
  Receipts.layer,
  Vaults.layer,
).pipe(Layer.provideMerge(Dictionary.layer));
