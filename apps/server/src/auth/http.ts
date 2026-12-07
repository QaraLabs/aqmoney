import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as ZenMoney from "../http/zenmoney.ts";
import * as Auth from "./Auth.ts";

/**
 * better-auth's OAuth provider has endpoints of its own under /api/auth: its authorize and
 * token, registration, introspection, its discovery document. They are not served. Clients get
 * ZenMoney's paths and answers (oauth/http.ts), which call the provider through `Auth.handle`.
 */
const oauthProvider = /^\/api\/auth\/(oauth2|admin\/oauth2|\.well-known)(\/|$)/;

export const layerRoutes = HttpRouter.add(
  "*",
  "/api/auth/*",
  // Untraced: the router's request span already covers it.
  Effect.fnUntraced(function* (request) {
    if (oauthProvider.test(request.url)) return ZenMoney.notFound();
    const auth = yield* Auth.Auth;
    const response = yield* auth.handle(yield* HttpServerRequest.toWeb(request));
    return HttpServerResponse.fromWeb(response);
  }),
);
