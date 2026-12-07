import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Auth from "./Auth.ts";

export const layerRoutes = HttpRouter.add(
  "*",
  "/api/auth/*",
  // Untraced: the router's request span already covers it.
  Effect.fnUntraced(function* (request) {
    const auth = yield* Auth.Auth;
    const response = yield* auth.handle(yield* HttpServerRequest.toWeb(request));
    return HttpServerResponse.fromWeb(response);
  }),
);
