// /v1/banks/*: ours, not ZenMoney's. The caller's bearer token authenticates, as on /v8/diff/.
// A connection's settings (the bank login and password) come in once, in the body of the request
// that makes it, and no answer ever carries them back.
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Authentication from "../auth/Authentication.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import * as Access from "../sync/access.ts";
import * as Json from "../json/Json.ts";
import * as Banks from "./Banks.ts";
import type { Plugin } from "./Catalog.ts";

const ConnectBody = Schema.Struct({
  plugin: Schema.String,
  /** The plugin's settings by the keys of its form. */
  preferences: Schema.optionalKey(Schema.NullOr(Schema.Record(Schema.String, Schema.Unknown))),
});
const decodeConnect = Schema.decodeUnknownEffect(ConnectBody);

const InputBody = Schema.Struct({
  promptId: Json.Int,
  /** null: there is no answer. */
  value: Schema.NullOr(Schema.String),
});
const decodeInput = Schema.decodeUnknownEffect(InputBody);

const AutoBody = Schema.Struct({ auto: Schema.Boolean });
const decodeAuto = Schema.decodeUnknownEffect(AutoBody);

/** A few statements in base64: a plugin takes files of up to a megabyte or so each. */
const statements = 16 * ZenMoney.smallBody;

const json = (body: unknown, status = 200) => HttpServerResponse.jsonUnsafe(body, { status });

const refusal = (status: number, error: string, extra?: Json.Members) =>
  json({ error, ...extra }, status);

/** The log names the failure, never its content. */
const internal = (failure: string, operation?: string) =>
  Effect.as(
    Effect.logError(
      "Bank sync request failed",
      operation === undefined ? { failure } : { failure, operation },
    ),
    refusal(500, "internal_error"),
  );

/** A plugin as a client needs it to draw the settings form. Empty texts and lists are left out. */
const pluginView = (plugin: Plugin) => ({
  id: plugin.id,
  description: plugin.description,
  company: plugin.company,
  codeRequired: plugin.codeRequired,
  preferences:
    plugin.preferences?.map((field) => ({
      key: field.key,
      kind: field.kind,
      title: field.title,
      ...(field.message !== "" && { message: field.message }),
      required: field.required,
      ...(field.inputType !== "" && { inputType: field.inputType }),
      ...(field.default !== "" && { default: field.default }),
      ...(field.options.length > 0 && { options: field.options }),
    })) ?? null,
});

/** What a route is given: the caller, the path's `:id`, and the request for its body. */
interface Call {
  readonly user: number;
  readonly id: string;
  readonly body: Effect.Effect<Json.Members, ZenMoney.BodyTooLarge | ZenMoney.InvalidBody>;
}

type Handler = (
  call: Call,
) => Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  | ZenMoney.BodyTooLarge
  | ZenMoney.InvalidBody
  | Schema.SchemaError
  | Effect.Error<
      ReturnType<
        Banks.Banks["Service"][
          | "connect"
          | "connections"
          | "disconnect"
          | "setAuto"
          | "startSync"
          | "job"
          | "answer"]
      >
    >,
  Banks.Banks
>;

/** A path of ours and what each method does there; errors are answered as `{"error": code}`. */
const route = (
  path: HttpRouter.PathInput,
  handlers: { readonly [method: string]: Handler },
  limit = ZenMoney.smallBody,
) =>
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
        // Bank connections write into any account, so they are the main user's (sync/access.ts).
        const user = yield* Access.mainSpace(yield* authentication.authenticate(request.headers));
        const { id = "" } = yield* HttpRouter.params;
        return yield* handler({ user, id, body: ZenMoney.readJson(request, limit) });
      },
      Effect.catchTags({
        Unauthorized: () => Effect.succeed(refusal(401, "unauthorized")),
        TooManyRequests: () => Effect.succeed(refusal(429, "too_many_requests")),
        MainUserOnly: () => Effect.succeed(refusal(403, "main_user_only")),
        BodyTooLarge: () => Effect.succeed(refusal(413, "invalid_request")),
        InvalidBody: () => Effect.succeed(refusal(400, "invalid_request")),
        SchemaError: () => Effect.succeed(refusal(400, "invalid_request")),
        UnknownPlugin: () => Effect.succeed(refusal(400, "unknown_plugin")),
        // The field's name, never its value.
        InvalidPreferences: ({ key, reason }) =>
          Effect.succeed(refusal(400, "invalid_preferences", { key, reason })),
        ConnectionNotFound: () => Effect.succeed(refusal(404, "not_found")),
        JobNotFound: () => Effect.succeed(refusal(404, "not_found")),
        ConnectionBusy: () => Effect.succeed(refusal(409, "busy")),
        NotWaiting: () => Effect.succeed(refusal(409, "not_waiting")),
        BanksNotConfigured: () => Effect.succeed(refusal(503, "not_configured")),
        ConnectionUnreadable: (error) => internal(error._tag),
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
  // The banks there are plugins for, each with its settings form.
  route("/v1/banks/plugins", {
    GET: Effect.fnUntraced(function* () {
      const banks = yield* Banks.Banks;
      return json((yield* banks.plugins).map(pluginView));
    }),
  }),
  route("/v1/banks/connections", {
    GET: Effect.fnUntraced(function* ({ user }) {
      const banks = yield* Banks.Banks;
      return json(yield* banks.connections(user));
    }),
    POST: Effect.fnUntraced(function* ({ body, user }) {
      const { plugin, preferences } = yield* decodeConnect(yield* body);
      const banks = yield* Banks.Banks;
      return json(yield* banks.connect(user, plugin, preferences ?? {}), 201);
    }),
  }),
  // What the connection imported stays. PATCH turns the daily sync on or off.
  route("/v1/banks/connections/:id", {
    PATCH: Effect.fnUntraced(function* ({ body, id, user }) {
      const { auto } = yield* decodeAuto(yield* body);
      const banks = yield* Banks.Banks;
      yield* banks.setAuto(user, id, auto);
      return HttpServerResponse.empty({ status: 204 });
    }),
    DELETE: Effect.fnUntraced(function* ({ id, user }) {
      const banks = yield* Banks.Banks;
      yield* banks.disconnect(user, id);
      return HttpServerResponse.empty({ status: 204 });
    }),
  }),
  // Starts a sync and answers its job, to be polled.
  route("/v1/banks/connections/:id/sync", {
    POST: Effect.fnUntraced(function* ({ id, user }) {
      const banks = yield* Banks.Banks;
      return json(yield* banks.startSync(user, id), 202);
    }),
  }),
  route("/v1/banks/jobs/:id", {
    GET: Effect.fnUntraced(function* ({ id, user }) {
      const banks = yield* Banks.Banks;
      return json(yield* banks.job(user, id));
    }),
  }),
  // The answer to the question the job shows: an SMS code, a captcha, or statement files.
  route(
    "/v1/banks/jobs/:id/input",
    {
      POST: Effect.fnUntraced(function* ({ body, id, user }) {
        const { promptId, value } = yield* decodeInput(yield* body);
        const banks = yield* Banks.Banks;
        yield* banks.answer(user, id, promptId, value);
        return HttpServerResponse.empty({ status: 204 });
      }),
    },
    statements,
  ),
);
