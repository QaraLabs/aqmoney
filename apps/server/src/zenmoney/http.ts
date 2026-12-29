// POST /v1/import/zenmoney and POST /v1/sync/zenmoney: ours, not ZenMoney's. The caller's bearer
// token authenticates, as on /v8/diff/. The ZenMoney token comes in the body, is used for the run
// and is never stored or logged.
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Authentication from "../auth/Authentication.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import * as Access from "../sync/access.ts";
import * as Importer from "./Importer.ts";
import * as Synchronizer from "./Synchronizer.ts";

import type * as Json from "../json/Json.ts";

const Body = Schema.Struct({
  /** The caller's ZenMoney access token. */
  token: Schema.NonEmptyString,
  dryRun: Schema.optionalKey(Schema.Boolean),
});
const decodeBody = Schema.decodeUnknownEffect(Body);

const refusal = (status: number, error: string, extra?: Json.Members) =>
  HttpServerResponse.jsonUnsafe({ error, ...extra }, { status });

/** The words of whoever refused, when there are any. */
const worded = (detail: string | undefined) => (detail === undefined ? {} : { message: detail });

/** The log names the failure, never its content: a message can quote a document. */
const internal = (failure: string, operation?: string) =>
  Effect.as(
    Effect.logError(
      "ZenMoney import failed",
      operation === undefined ? { failure } : { failure, operation },
    ),
    refusal(500, "internal_error"),
  );

const unavailable = {
  request: refusal(502, "zenmoney_unavailable"),
  response: refusal(502, "zenmoney_unexpected_response"),
  size: refusal(413, "zenmoney_account_too_large"),
};

/** A route of ours that takes `{token, dryRun?}` and answers JSON, errors as `{"error": code}`. */
const route = <A, R>(
  path: HttpRouter.PathInput,
  run: (
    user: number,
    body: typeof Body.Type,
  ) => Effect.Effect<
    A,
    Effect.Error<
      | ReturnType<Importer.Importer["Service"]["importAccount"]>
      | ReturnType<Synchronizer.Synchronizer["Service"]["synchronize"]>
    >,
    R
  >,
) =>
  // Every method, so the CORS middleware meets the preflight.
  HttpRouter.add(
    "*",
    path,
    Effect.fnUntraced(
      function* (request: HttpServerRequest.HttpServerRequest) {
        if (request.method !== "POST") {
          return refusal(405, "method_not_allowed");
        }
        const authentication = yield* Authentication.Authentication;
        // A copy of a whole ZenMoney account is the main user's to make (sync/access.ts).
        const user = yield* Access.mainSpace(yield* authentication.authenticate(request.headers));
        const body = yield* decodeBody(yield* ZenMoney.readJson(request, ZenMoney.smallBody));
        return HttpServerResponse.jsonUnsafe(yield* run(user, body));
      },
      Effect.catchTags({
        Unauthorized: () => Effect.succeed(refusal(401, "unauthorized")),
        TooManyRequests: () => Effect.succeed(refusal(429, "too_many_requests")),
        MainUserOnly: () => Effect.succeed(refusal(403, "main_user_only")),
        BodyTooLarge: () => Effect.succeed(refusal(413, "invalid_request")),
        InvalidBody: () => Effect.succeed(refusal(400, "invalid_request")),
        SchemaError: () => Effect.succeed(refusal(400, "invalid_request")),
        AccountNotEmpty: () => Effect.succeed(refusal(409, "account_not_empty")),
        NotLinked: () => Effect.succeed(refusal(409, "not_linked")),
        UnknownInstrument: ({ codes }) =>
          Effect.succeed(refusal(422, "unknown_instrument", { codes })),
        InvalidZenMoneyData: ({ detail }) =>
          Effect.succeed(refusal(422, "invalid_zenmoney_data", worded(detail))),
        TokenRejected: () => Effect.succeed(refusal(422, "zenmoney_token_rejected")),
        ZenMoneyRejected: ({ detail }) =>
          Effect.succeed(refusal(422, "zenmoney_rejected", worded(detail))),
        ZenMoneyUnavailable: ({ reason }) => Effect.succeed(unavailable[reason]),
        DatabaseError: (error) => internal(error._tag, error.operation),
        CurrencyUnavailable: (error) => internal(error._tag),
      }),
      Effect.catchCause((cause) => {
        const defect = Cause.squash(cause);
        return internal(defect instanceof Error ? defect.name : "defect");
      }),
    ),
  );

export const layerRoutes = Layer.mergeAll(
  // Copies the ZenMoney account behind the token into the caller's new account.
  route(
    "/v1/import/zenmoney",
    Effect.fnUntraced(function* (user, body) {
      const importer = yield* Importer.Importer;
      return { imported: yield* importer.importAccount(user, Redacted.make(body.token)) };
    }),
  ),
  // Two-way sync with the ZenMoney account the caller imported from.
  route(
    "/v1/sync/zenmoney",
    Effect.fnUntraced(function* (user, body) {
      const synchronizer = yield* Synchronizer.Synchronizer;
      return yield* synchronizer.synchronize(user, Redacted.make(body.token), body.dryRun ?? false);
    }),
  ),
);
