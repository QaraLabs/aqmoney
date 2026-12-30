// The API reference: Scalar at /docs, the OpenAPI document at /openapi.json, and / sends a visitor
// to the reference, as t3code's relay does. Scalar is the copy bundled with Effect, so the page
// loads no script from anywhere else.
import * as Effect from "effect/Effect";
import * as Function from "effect/Function";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpApiScalar from "effect/http-api/HttpApiScalar";
import * as OpenApi from "effect/http-api/OpenApi";

import { Api } from "./Api.ts";

const openApi = Function.memoize((api: typeof Api) =>
  HttpServerResponse.jsonUnsafe(OpenApi.fromApi(api), {
    headers: { "Cache-Control": "public, max-age=3600" },
  }),
);

export const layerRoutes = Layer.mergeAll(
  HttpApiScalar.layer(Api, { path: "/docs" }),
  HttpRouter.add(
    "GET",
    "/openapi.json",
    Effect.sync(() => openApi(Api)),
  ),
  HttpRouter.add(
    "GET",
    "/",
    HttpServerResponse.redirect("/docs", { headers: { "Cache-Control": "public, max-age=3600" } }),
  ),
);
