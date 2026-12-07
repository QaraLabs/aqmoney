import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";

import * as Authentication from "../auth/Authentication.ts";
import * as ServerConfig from "../config.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import * as Json from "../json/Json.ts";
import * as Suggest from "./Suggest.ts";

/** ZenMoney's 500 for a failure of ours. The log names the failure, never its content. */
const internal = (failure: string, operation?: string) =>
  Effect.as(
    Effect.logError(
      "Suggest failed",
      operation === undefined ? { failure } : { failure, operation },
    ),
    ZenMoney.serverError(),
  );

const suggest = Effect.fnUntraced(
  function* (request: HttpServerRequest.HttpServerRequest) {
    // Not recorded for suggest; answered like diff's.
    if (request.method === "OPTIONS") return ZenMoney.preflight(request);
    const authentication = yield* Authentication.Authentication;
    const suggest = yield* Suggest.Suggest;
    // The body is parsed before the token is looked at, as for a diff (probe 034).
    const body = yield* ZenMoney.readJsonValue(request, ZenMoney.smallBody);
    const user = yield* authentication.authenticate(request.headers);
    const answer = yield* suggest.answer(user, body);
    return ZenMoney.json(200, Json.stringify(answer), ZenMoney.allowOrigin);
  },
  Effect.catchTags({
    BodyTooLarge: (error) => Effect.succeed(ZenMoney.bodyError(error)),
    InvalidBody: (error) => Effect.succeed(ZenMoney.bodyError(error)), // probe 013
    Unauthorized: Effect.fnUntraced(function* (error) {
      const { publicUrl } = yield* ServerConfig.ServerConfig;
      return ZenMoney.unauthorized(publicUrl, error.invalidToken); // probes 010, 011
    }),
    TooManyRequests: () => Effect.succeed(ZenMoney.tooManyRequests()),
    // Ours: ZenMoney's answer to a long array is not recorded.
    TooManyItems: () =>
      Effect.succeed(ZenMoney.json(400, '{"error":"invalid_request"}', ZenMoney.allowOrigin)),
    DatabaseError: (error) => internal(error._tag, error.operation),
    CurrencyUnavailable: (error) => internal(error._tag),
  }),
  Effect.catchCause((cause) => {
    const defect = Cause.squash(cause);
    return internal(defect instanceof Error ? defect.name : "defect");
  }),
);

/**
 * `/v8/suggest/` for any method: a GET, which has no body, is answered `{}` like an empty object
 * (probe 012).
 */
export const layerRoutes = HttpRouter.add("*", "/v8/suggest/", suggest);
