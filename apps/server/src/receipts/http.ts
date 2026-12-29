import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Authentication from "../auth/Authentication.ts";
import * as ServerConfig from "../config.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import * as Json from "../json/Json.ts";
import * as Receipts from "./Receipts.ts";

/** A body without a code (probe 223). */
const wrongRequest = () =>
  ZenMoney.json(400, '{"error":{"message":"Wrong request","code":"invalid_request"}}');

/** ZenMoney's answer to a code that is no receipt's, and ours to a fetch that failed (probe 224). */
const failed = () => ZenMoney.json(500, '{"error":"invalid_request"}');

/**
 * A guess: ZenMoney's own answer for a receipt it does not find is not recorded; the shape
 * follows probe 223. The web app reads a 404 as "no receipt".
 */
const notFound = () =>
  ZenMoney.json(404, '{"error":{"message":"Receipt not found","code":"notFound"}}');

/** The log names the failure, never the code: it identifies a purchase. */
const internal = (failure: string, detail?: string) =>
  Effect.as(
    Effect.logError("Receipt failed", detail === undefined ? { failure } : { failure, detail }),
    failed(),
  );

const receipt = Effect.fnUntraced(
  function* (request: HttpServerRequest.HttpServerRequest) {
    // ZenMoney answers its nginx 404 to any other method.
    if (request.method !== "POST") {
      return ZenMoney.notFound();
    }
    const authentication = yield* Authentication.Authentication;
    const receipts = yield* Receipts.Receipts;
    // The body is parsed before the token is looked at, as for a diff.
    const { code } = yield* ZenMoney.readJson(request, ZenMoney.smallBody);
    yield* authentication.authenticate(request.headers);
    if (typeof code !== "string" || code === "") {
      return wrongRequest();
    }
    return ZenMoney.json(200, Json.stringify(yield* receipts.byCode(code)));
  },
  Effect.catchTags({
    BodyTooLarge: (error) => Effect.succeed(ZenMoney.bodyError(error)),
    InvalidBody: (error) => Effect.succeed(ZenMoney.bodyError(error)),
    Unauthorized: Effect.fnUntraced(function* (error) {
      const { publicUrl } = yield* ServerConfig.ServerConfig;
      return ZenMoney.unauthorized(publicUrl, error.invalidToken);
    }),
    TooManyRequests: () => Effect.succeed(ZenMoney.tooManyRequests()),
    NotAReceipt: () => Effect.succeed(failed()),
    ReceiptNotFound: () => Effect.succeed(notFound()),
    ReceiptFailed: (error) => internal(error._tag, error.reason),
    DatabaseError: (error) => internal(error._tag, error.operation),
    CurrencyUnavailable: (error) => internal(error._tag),
  }),
  Effect.catchCause((cause) => {
    const defect = Cause.squash(cause);
    return internal(defect instanceof Error ? defect.name : "defect");
  }),
);

/**
 * `/parse_qr_code/`. ZenMoney answers it without CORS: its web client relays the call through
 * its own server. Ours is called from a browser too, so a request that names an Origin gets the
 * header, and its preflight an answer; the recordings, which name none, are answered as recorded.
 */
export const layerRoutes = HttpRouter.add(
  "*",
  "/parse_qr_code/",
  Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
    const browser = request.headers["origin"] !== undefined;
    if (request.method === "OPTIONS" && browser) {
      return ZenMoney.preflight(request);
    }
    const response = yield* receipt(request);
    return browser ? HttpServerResponse.setHeaders(response, ZenMoney.allowOrigin) : response;
  }),
);
