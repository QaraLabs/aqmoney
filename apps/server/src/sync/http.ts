import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";

import * as Authentication from "../auth/Authentication.ts";
import * as ServerConfig from "../config.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import * as Sync from "./Sync.ts";

/**
 * ZenMoney's 500 for a failure of ours. The log names the failure, never its content: a message
 * can quote a document, and documents hold amounts.
 */
const internal = (failure: string, operation?: string) =>
  Effect.as(
    Effect.logError("Diff failed", operation === undefined ? { failure } : { failure, operation }),
    ZenMoney.serverError(),
  );

const diff = Effect.fnUntraced(
  function* (request: HttpServerRequest.HttpServerRequest) {
    if (request.method === "OPTIONS") return ZenMoney.preflight(request);
    if (request.method !== "POST") return ZenMoney.notFound(); // probe 031: GET is nginx's 404
    const authentication = yield* Authentication.Authentication;
    const sync = yield* Sync.Sync;
    // ZenMoney parses the body before it looks at the token (probe 034 beats 032), but how much
    // body is read depends on the token, so the token is settled first and its refusal kept.
    const user = yield* Effect.result(authentication.authenticate(request.headers));
    const body = yield* ZenMoney.readJson(
      request,
      Result.isSuccess(user) ? ZenMoney.maxBody : ZenMoney.smallBody,
    );
    if (Result.isFailure(user)) return yield* user.failure;
    const result = yield* sync.diff(user.success, body);
    return ZenMoney.json(200, result.body, {
      ...ZenMoney.allowOrigin,
      "Object-Count": String(result.count),
    });
  },
  Effect.catchTags({
    BodyTooLarge: (error) => Effect.succeed(ZenMoney.bodyError(error)),
    InvalidBody: (error) => Effect.succeed(ZenMoney.bodyError(error)),
    Unauthorized: Effect.fnUntraced(function* (error) {
      const { publicUrl } = yield* ServerConfig.ServerConfig;
      return ZenMoney.unauthorized(publicUrl, error.invalidToken);
    }),
    TooManyRequests: () => Effect.succeed(ZenMoney.tooManyRequests()),
    // The body, key order included, is recorded (probe 185: details first).
    ValidationError: ({ details, message }) =>
      Effect.succeed(
        ZenMoney.json(
          400,
          JSON.stringify({
            error: { ...(details && { details }), code: "validationError", message },
          }),
          ZenMoney.allowOrigin,
        ),
      ),
    // ZenMoney's own generic 500 (probes 243, 250, 252): nothing of ours failed.
    ServerError: () => Effect.succeed(ZenMoney.serverError()),
    DatabaseError: (error) => internal(error._tag, error.operation),
    CurrencyUnavailable: (error) => internal(error._tag),
  }),
  Effect.catchCause((cause) => {
    const defect = Cause.squash(cause);
    return internal(defect instanceof Error ? defect.name : "defect");
  }),
);

/**
 * `POST /v8/diff/` and its preflight; any other method is the nginx 404. The path is the recorded
 * one, slash included: what ZenMoney answers without it is not recorded, and here that is the
 * fallback's 404.
 */
export const layerRoutes = HttpRouter.add("*", "/v8/diff/", diff);
