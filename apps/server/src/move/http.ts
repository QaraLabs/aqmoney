// /v1/move: takes an account made with an email and a password out of this server, for the app to seal it into one this
// server cannot read, and deletes it here. The password is in the body of each call and is never logged.
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as AddressLimiter from "../auth/AddressLimiter.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import * as Move from "./Move.ts";

const upTo = (length: number) =>
  Schema.NonEmptyString.pipe(Schema.check(Schema.isMaxLength(length)));
/** No longer than an address, and than what a password could be set to. Anyone may send these. */
const Credentials = Schema.Struct({ email: upTo(254), password: upTo(128) });
/** `state` as it came with the account. */
const Removal = Schema.Struct({ ...Credentials.fields, state: upTo(64) });

const refusal = (status: number, error: string) =>
  HttpServerResponse.jsonUnsafe({ error }, { status });

/** The log names the failure, never its content. */
const internal = (failure: string) =>
  Effect.as(Effect.logError("Move failed", { failure }), refusal(500, "internal_error"));

export const layerRoutes = HttpRouter.add(
  "*",
  "/v1/move",
  Effect.fnUntraced(
    function* (request: HttpServerRequest.HttpServerRequest) {
      if (request.method !== "POST" && request.method !== "DELETE") {
        return refusal(405, "method_not_allowed");
      }
      const addresses = yield* AddressLimiter.AddressLimiter;
      if (!(yield* addresses.allow(request, "signIn"))) {
        return refusal(429, "too_many_requests");
      }
      const move = yield* Move.Move;
      if (request.method === "DELETE") {
        const { email, password, state } = yield* ZenMoney.readAs(request, Removal);
        yield* move.remove(email, Redacted.make(password), state);
        return HttpServerResponse.empty({ status: 204 });
      }
      const { email, password } = yield* ZenMoney.readAs(request, Credentials);
      return HttpServerResponse.jsonUnsafe(yield* move.read(email, Redacted.make(password)), {
        headers: { "Cache-Control": "no-store" },
      });
    },
    Effect.catchTags({
      WrongCredentials: () => Effect.succeed(refusal(401, "wrong_credentials")),
      TooManyAttempts: () => Effect.succeed(refusal(429, "too_many_attempts")),
      SharedAccount: () => Effect.succeed(refusal(409, "shared_account")),
      Changed: () => Effect.succeed(refusal(409, "behind")),
      BodyTooLarge: () => Effect.succeed(refusal(413, "invalid_request")),
      InvalidBody: () => Effect.succeed(refusal(400, "invalid_request")),
      SchemaError: () => Effect.succeed(refusal(400, "invalid_request")),
      DatabaseError: ({ operation }) => internal(operation),
    }),
    Effect.catchCause((cause) => {
      const defect = Cause.squash(cause);
      return internal(defect instanceof Error ? defect.name : "defect");
    }),
  ),
);
