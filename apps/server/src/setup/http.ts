// /v1/setup and /v1/preferences: ours, not ZenMoney's. What the web app keeps here for the caller's
// other devices: their ZenMoney token and their settings. Only the web app's own OAuth tokens may
// reach them: a client the user let read their data here must not get the key to their ZenMoney
// account with it. Nothing logs a body.
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Authentication from "../auth/Authentication.ts";
import * as ServerConfig from "../config.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import type * as Json from "../json/Json.ts";
import type * as Database from "../persistence/Database.ts";
import * as Setup from "./Setup.ts";

const decodeSetup = Schema.decodeUnknownEffect(Setup.SavedSetup);

// Far more settings than the app has, and longer ones.
const decodePreferences = Schema.decodeUnknownEffect(
  Schema.Record(
    Schema.String.pipe(Schema.check(Schema.isMaxLength(64))),
    Schema.String.pipe(Schema.check(Schema.isMaxLength(16_384))),
  ).pipe(Schema.check(Schema.isMaxProperties(64))),
);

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
const isWebAppClient = (webOrigins: ReadonlyArray<string>, clientId: string | undefined) =>
  clientId !== undefined && webOrigins.some((origin) => clientId === `${origin}/api/oauth-client`);

type Handler = (
  user: number,
  body: Effect.Effect<Json.Members, ZenMoney.BodyTooLarge | ZenMoney.InvalidBody>,
  request: HttpServerRequest.HttpServerRequest,
) => Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  ZenMoney.BodyTooLarge | ZenMoney.InvalidBody | Schema.SchemaError | Database.DatabaseError,
  Setup.Setup
>;

const noStore = { "Cache-Control": "no-store" };
const done = HttpServerResponse.empty({ status: 204 });

/** A path of ours, for the web app only, and what each method does there. */
const route = (path: HttpRouter.PathInput, handlers: { readonly [method: string]: Handler }) =>
  // Every method, so the CORS middleware meets the preflight.
  HttpRouter.add(
    "*",
    path,
    Effect.fnUntraced(
      function* (request: HttpServerRequest.HttpServerRequest) {
        const handler = handlers[request.method];
        if (handler === undefined) {
          return refusal(405, "method_not_allowed");
        }
        const authentication = yield* Authentication.Authentication;
        const { webOrigins } = yield* ServerConfig.ServerConfig;
        const { user, clientId } = yield* authentication.authenticate(request.headers);
        if (!isWebAppClient(webOrigins, clientId)) {
          return refusal(403, "web_app_only");
        }
        return yield* handler(user, ZenMoney.readJson(request, ZenMoney.smallBody), request);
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

export const layerRoutes = Layer.mergeAll(
  route("/v1/setup", {
    GET: Effect.fnUntraced(function* (user) {
      const setups = yield* Setup.Setup;
      return HttpServerResponse.jsonUnsafe(
        { setup: yield* setups.get(user) },
        { headers: noStore },
      );
    }),
    PUT: Effect.fnUntraced(function* (user, body) {
      const setups = yield* Setup.Setup;
      yield* setups.put(user, yield* decodeSetup(yield* body));
      return done;
    }),
    DELETE: Effect.fnUntraced(function* (user) {
      const setups = yield* Setup.Setup;
      yield* setups.remove(user);
      return done;
    }),
  }),
  // A value is the app's JSON as text: the server keeps it and reads nothing in it.
  route("/v1/preferences", {
    GET: Effect.fnUntraced(function* (user, _body, request) {
      const setups = yield* Setup.Setup;
      const rows = yield* setups.preferences(user);
      const sorted = [...rows].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      const payload = JSON.stringify({
        preferences: Object.fromEntries(sorted.map((row) => [row.key, row.value])),
      });
      const tag = ZenMoney.weakEtag(Buffer.from(payload, "utf8"));
      if (request.headers["if-none-match"] === tag) {
        return HttpServerResponse.empty({ status: 304, headers: { ...noStore, ETag: tag } });
      }
      return HttpServerResponse.text(payload, {
        status: 200,
        contentType: "application/json; charset=utf-8",
        headers: { ...noStore, ETag: tag },
      });
    }),
    PUT: Effect.fnUntraced(function* (user, body) {
      const setups = yield* Setup.Setup;
      yield* setups.putPreferences(user, Object.entries(yield* decodePreferences(yield* body)));
      return done;
    }),
  }),
);
