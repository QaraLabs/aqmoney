// GET /v1/export and POST /v1/import/backup: ours, not ZenMoney's. The caller's bearer token
// authenticates, as on /v8/diff/. A backup holds the whole account, so nothing of it is logged.
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Authentication from "../auth/Authentication.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import * as Access from "../sync/access.ts";
import * as Backup from "./Backup.ts";

import type * as Json from "../json/Json.ts";

const refusal = (status: number, error: string, extra?: Json.Members) =>
  HttpServerResponse.jsonUnsafe({ error, ...extra }, { status });

/** The log names the failure, never its content: a message can quote a document. */
const internal = (failure: string, operation?: string) =>
  Effect.as(
    Effect.logError(
      "Backup failed",
      operation === undefined ? { failure } : { failure, operation },
    ),
    refusal(500, "internal_error"),
  );

/** A route of ours for one method; every method is routed, so the CORS middleware meets the preflight. */
const route = (
  path: HttpRouter.PathInput,
  method: "GET" | "POST",
  run: (
    caller: Access.Caller,
    request: HttpServerRequest.HttpServerRequest,
  ) => Effect.Effect<
    HttpServerResponse.HttpServerResponse,
    Backup.Failure | Access.MainUserOnly | ZenMoney.BodyTooLarge | ZenMoney.InvalidBody,
    Backup.Backup
  >,
) =>
  HttpRouter.add(
    "*",
    path,
    Effect.fnUntraced(
      function* (request: HttpServerRequest.HttpServerRequest) {
        if (request.method !== method) {
          return refusal(405, "method_not_allowed");
        }
        const authentication = yield* Authentication.Authentication;
        return yield* run(yield* authentication.authenticate(request.headers), request);
      },
      Effect.catchTags({
        Unauthorized: () => Effect.succeed(refusal(401, "unauthorized")),
        TooManyRequests: () => Effect.succeed(refusal(429, "too_many_requests")),
        MainUserOnly: () => Effect.succeed(refusal(403, "main_user_only")),
        BodyTooLarge: () => Effect.succeed(refusal(413, "invalid_request")),
        InvalidBody: () => Effect.succeed(refusal(400, "invalid_request")),
        InvalidBackup: () => Effect.succeed(refusal(400, "invalid_backup")),
        AccountNotEmpty: () => Effect.succeed(refusal(409, "account_not_empty")),
        UnknownInstrument: ({ codes }) =>
          Effect.succeed(refusal(422, "unknown_instrument", { codes })),
        InvalidZenMoneyData: ({ detail }) =>
          Effect.succeed(
            refusal(422, "invalid_backup_data", detail === undefined ? {} : { message: detail }),
          ),
        DatabaseError: (error) => internal(error._tag, error.operation),
      }),
      Effect.catchCause((cause) => {
        const defect = Cause.squash(cause);
        return internal(defect instanceof Error ? defect.name : "defect");
      }),
    ),
  );

export const layerRoutes = Layer.mergeAll(
  // The caller's whole account as a backup file.
  route(
    "/v1/export",
    "GET",
    Effect.fnUntraced(function* (caller) {
      const backup = yield* Backup.Backup;
      return HttpServerResponse.text(yield* backup.export(caller), {
        contentType: "application/json",
        headers: { "Content-Disposition": 'attachment; filename="aqmoney-backup.json"' },
      });
    }),
  ),
  // A backup file into the caller's new account; a member has none of their own.
  route(
    "/v1/import/backup",
    "POST",
    Effect.fnUntraced(function* (caller, request) {
      const backup = yield* Backup.Backup;
      const space = yield* Access.mainSpace(caller);
      const file = yield* ZenMoney.readJson(request, ZenMoney.maxBody);
      return HttpServerResponse.jsonUnsafe({ imported: yield* backup.restore(space, file) });
    }),
  ),
);
