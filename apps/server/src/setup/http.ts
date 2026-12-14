// GET, PUT and DELETE /v1/setup: ours, not ZenMoney's. The caller's saved setup, which holds their
// ZenMoney token, so only the web app's own OAuth tokens may reach it: a client the user let read
// their data here must not get the key to their ZenMoney account with it. Nothing logs a body.
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Auth from "../auth/Auth.ts";
import * as Authentication from "../auth/Authentication.ts";
import * as ServerConfig from "../config.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import * as Setup from "./Setup.ts";

const decodeSetup = Schema.decodeUnknownEffect(Setup.SavedSetup);

const refusal = (status: number, error: string) =>
  HttpServerResponse.jsonUnsafe({ error }, { status });

/** The log names the failure, never its content. */
const internal = (failure: string, operation?: string) =>
  Effect.as(
    Effect.logError(
      "Saved setup request failed",
      operation === undefined ? { failure } : { failure, operation },
    ),
    refusal(500, "internal_error"),
  );

/** Whether the bearer token was given to the web app, by any of the origins it is served from. */
const fromWebApp = Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
  const { webOrigins } = yield* ServerConfig.ServerConfig;
  const auth = yield* Auth.Auth;
  const token = request.headers["authorization"]?.replace(/^bearer +/i, "") ?? "";
  const client = yield* auth.tokenClient(token);
  return webOrigins.some((origin) => client === `${origin}/api/oauth-client`);
});

export const layerRoutes = HttpRouter.add(
  // Every method, so the CORS middleware meets the preflight.
  "*",
  "/v1/setup",
  Effect.fnUntraced(
    function* (request: HttpServerRequest.HttpServerRequest) {
      const { method } = request;
      if (method !== "GET" && method !== "PUT" && method !== "DELETE")
        return refusal(405, "method_not_allowed");
      const authentication = yield* Authentication.Authentication;
      const { user } = yield* authentication.authenticate(request.headers);
      if (!(yield* fromWebApp(request))) return refusal(403, "web_app_only");
      const setups = yield* Setup.Setup;
      if (method === "GET") {
        return HttpServerResponse.jsonUnsafe(
          { setup: yield* setups.get(user) },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
      if (method === "PUT") {
        const body = yield* ZenMoney.readJson(request, ZenMoney.smallBody);
        yield* setups.put(user, yield* decodeSetup(body));
      } else yield* setups.remove(user);
      return HttpServerResponse.empty({ status: 204 });
    },
    Effect.catchTags({
      Unauthorized: () => Effect.succeed(refusal(401, "unauthorized")),
      TooManyRequests: () => Effect.succeed(refusal(429, "too_many_requests")),
      BodyTooLarge: () => Effect.succeed(refusal(413, "invalid_request")),
      InvalidBody: () => Effect.succeed(refusal(400, "invalid_request")),
      SchemaError: () => Effect.succeed(refusal(400, "invalid_request")),
      DatabaseError: (error) => internal(error._tag, error.operation),
      CurrencyUnavailable: (error) => internal(error._tag),
    }),
    Effect.catchCause((cause) => {
      const defect = Cause.squash(cause);
      return internal(defect instanceof Error ? defect.name : "defect");
    }),
  ),
);
