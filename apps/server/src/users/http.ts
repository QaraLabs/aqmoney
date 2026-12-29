// /v1/members: ours, not ZenMoney's. The users who share one space (docs/internals/shared-access.md).
// The caller's bearer token authenticates, as on /v8/diff/. Passwords are never logged.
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
import type * as Json from "../json/Json.ts";
import type * as Access from "../sync/access.ts";
import * as Members from "./Members.ts";

const decodeAdd = Schema.decodeUnknownEffect(
  Schema.Struct({ email: Schema.String, name: Schema.String, password: Schema.String }),
);
const decodePassword = Schema.decodeUnknownEffect(Schema.Struct({ password: Schema.String }));
const decodeRemove = Schema.decodeUnknownEffect(Schema.Struct({ accounts: Members.Disposal }));
const decodeId = Schema.decodeUnknownEffect(
  Schema.NumberFromString.pipe(Schema.check(Schema.isInt())),
);

const refusal = (status: number, error: string, extra?: Json.Members) =>
  HttpServerResponse.jsonUnsafe({ error, ...extra }, { status });

/** The log names the failure, never its content. */
const internal = (failure: string, operation?: string) =>
  Effect.as(
    Effect.logError(
      "Members request failed",
      operation === undefined ? { failure } : { failure, operation },
    ),
    refusal(500, "internal_error"),
  );

/** What a route is given: the caller, the path's `:id`, and the request for its body. */
interface Call {
  readonly caller: Access.Caller;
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
  | Effect.Error<ReturnType<Members.Members["Service"]["list" | "add" | "setPassword" | "remove"]>>,
  Members.Members
>;

/** A path of ours and what each method does there; errors are answered as `{"error": code}`. */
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
        const caller = yield* authentication.authenticate(request.headers);
        const { id = "" } = yield* HttpRouter.params;
        return yield* handler({ caller, id, body: ZenMoney.readJson(request, ZenMoney.smallBody) });
      },
      Effect.catchTags({
        Unauthorized: () => Effect.succeed(refusal(401, "unauthorized")),
        TooManyRequests: () => Effect.succeed(refusal(429, "too_many_requests")),
        BodyTooLarge: () => Effect.succeed(refusal(413, "invalid_request")),
        InvalidBody: () => Effect.succeed(refusal(400, "invalid_request")),
        SchemaError: () => Effect.succeed(refusal(400, "invalid_request")),
        MainUserOnly: () => Effect.succeed(refusal(403, "main_user_only")),
        MemberNotFound: () => Effect.succeed(refusal(404, "not_found")),
        // The member's login is gone from under them; as good as no member.
        UserNotFound: () => Effect.succeed(refusal(404, "not_found")),
        PasswordRefused: () => Effect.succeed(refusal(400, "password_refused")),
        // better-auth's code only, such as USER_ALREADY_EXISTS or PASSWORD_TOO_SHORT.
        SignUpRefused: ({ code }) => Effect.succeed(refusal(400, "sign_up_refused", { code })),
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
  route("/v1/members", {
    // Everyone sees who shares the account, and whether they are its main user.
    GET: Effect.fnUntraced(function* ({ caller }) {
      const members = yield* Members.Members;
      return HttpServerResponse.jsonUnsafe({
        user: caller.user,
        members: yield* members.list(caller),
      });
    }),
    POST: Effect.fnUntraced(function* ({ caller, body }) {
      const { email, name, password } = yield* decodeAdd(yield* body);
      const members = yield* Members.Members;
      const id = yield* members.add(caller, { email, name, password: Redacted.make(password) });
      return HttpServerResponse.jsonUnsafe({ id }, { status: 201 });
    }),
  }),
  route("/v1/members/:id", {
    DELETE: Effect.fnUntraced(function* ({ caller, id, body }) {
      const { accounts } = yield* decodeRemove(yield* body);
      const members = yield* Members.Members;
      yield* members.remove(caller, yield* decodeId(id), accounts);
      return HttpServerResponse.empty({ status: 204 });
    }),
  }),
  route("/v1/members/:id/password", {
    POST: Effect.fnUntraced(function* ({ caller, id, body }) {
      const { password } = yield* decodePassword(yield* body);
      const members = yield* Members.Members;
      yield* members.setPassword(caller, yield* decodeId(id), Redacted.make(password));
      return HttpServerResponse.empty({ status: 204 });
    }),
  }),
);
