// ZenMoney's HTTP answers as the recordings show them: a body with its Express-style ETag, the
// JSON content type, CORS, the nginx 404 and the answers of the body parser. Shared by every
// ZenMoney-compatible route.
import { createHash } from "node:crypto";

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Json from "../json/Json.ts";

/**
 * The cap on an authenticated diff body. ZenMoney's limit is not known; a full push of a large
 * account fits in this.
 */
export const maxBody = 64 << 20;
/**
 * The cap on every other body, and on a diff body whose token does not check out: the body is
 * parsed before the token is refused, as ZenMoney does (probe 034), so an anonymous caller must
 * not get the large limit.
 */
export const smallBody = 1 << 20;

/** The body is over the limit. */
export class BodyTooLarge extends Schema.TaggedError<BodyTooLarge>()("BodyTooLarge", {
  limit: Schema.Number,
}) {
  override get message(): string {
    return `The request body is over ${this.limit} bytes`;
  }
}

/** The body is not JSON, or could not be read: the client went away. */
export class InvalidBody extends Schema.TaggedError<InvalidBody>()("InvalidBody", {}) {
  override get message(): string {
    return "The request body is not valid JSON";
  }
}

/** The CORS header of every answer but a preflight (probe). */
export const allowOrigin = { "Access-Control-Allow-Origin": "*" };

/** Express's weak ETag: W/"<length in hex>-<first 27 characters of the base64 SHA-1>" (probe). */
export const weakEtag = (body: Uint8Array): string =>
  `W/"${body.length.toString(16)}-${createHash("sha1").update(body).digest("base64").slice(0, 27)}"`;

/** A body with its length and, unless told otherwise, its ETag. No Content-Type unless the headers carry one. */
export const body = (
  status: number,
  text: string,
  headers?: Record<string, string>,
  options?: { readonly etag: false },
): HttpServerResponse.HttpServerResponse => {
  const bytes = Buffer.from(text, "utf8");
  return HttpServerResponse.raw(bytes, {
    status,
    contentLength: bytes.length,
    headers: options?.etag === false ? { ...headers } : { ...headers, ETag: weakEtag(bytes) },
  });
};

/** JSON text with ZenMoney's content type. */
export const json = (
  status: number,
  text: string,
  headers?: Record<string, string>,
): HttpServerResponse.HttpServerResponse =>
  body(status, text, { ...headers, "Content-Type": "application/json; charset=utf-8" });

/** ZenMoney's nginx answer for an unknown path, and for a known one with another method (probes 031, 227). */
export const notFound = (): HttpServerResponse.HttpServerResponse =>
  body(
    404,
    '<html>\n<head><title>404 Not Found</title></head>\n<body bgcolor="white">\n<center><h1>404 Not Found</h1></center>\n<hr><center>nginx</center>\n</body>\n</html>\n',
    { "Content-Type": "text/html; charset=utf-8" },
  );

/** The body parser's failure, without CORS (probe 034). */
export const invalidRequest = (status = 400): HttpServerResponse.HttpServerResponse =>
  json(status, '{"error":"invalid_request"}');

/** ZenMoney's own 500 (probe 243). */
export const serverError = (): HttpServerResponse.HttpServerResponse =>
  json(
    500,
    '{"error":{"message":"Server inner error. Try again after some time. If error occurs again please connect Zenmoney support service.","code":"serverError"}}',
    allowOrigin,
  );

/**
 * A missing or refused token (probes 032, 033): a text body without a Content-Type. `realm` is
 * where clients reach the server.
 */
export const unauthorized = (
  realm: string,
  invalidToken: boolean,
): HttpServerResponse.HttpServerResponse =>
  body(
    401,
    "Unauthorized",
    {
      ...allowOrigin,
      "WWW-Authenticate": `Bearer realm=${JSON.stringify(realm)}${invalidToken ? ', error="invalid_token"' : ""}`,
    },
    { etag: false },
  );

/** ZenMoney's 429 body. Its headers are not recorded. */
export const tooManyRequests = (): HttpServerResponse.HttpServerResponse =>
  json(429, '{"error":{"code":"tooManyRequests","message":"Too many requests"}}', allowOrigin);

/** Preflight cache duration in seconds: eliminates repeat OPTIONS requests on cross-origin calls. */
export const preflightMaxAge = 86_400;

/** The answer to a preflight (probes 037, 285): any origin, allowed methods, asked headers. */
export const preflight = (
  request: HttpServerRequest.HttpServerRequest,
  methods = "POST",
): HttpServerResponse.HttpServerResponse => {
  const asked = request.headers["access-control-request-headers"] || undefined;
  return HttpServerResponse.empty({
    status: 204,
    headers: {
      ...allowOrigin,
      "Access-Control-Allow-Methods": methods,
      "Access-Control-Max-Age": String(preflightMaxAge),
      "Content-Length": "0",
      Vary: asked && "Access-Control-Request-Headers",
      "Access-Control-Allow-Headers": asked,
    },
  });
};

/** The whole body; fails as soon as it passes `limit` bytes. */
export const readBytes = Effect.fn("zenmoney.readBytes")(function* (
  request: HttpServerRequest.HttpServerRequest,
  limit: number,
) {
  const chunks: Array<Uint8Array> = [];
  let size = 0;
  yield* Stream.runForEach(request.stream, (chunk) => {
    size += chunk.length;
    if (size > limit) {
      return Effect.fail(new BodyTooLarge({ limit }));
    }
    chunks.push(chunk);
    return Effect.void;
  }).pipe(Effect.catchTag("HttpServerError", () => Effect.fail(new InvalidBody())));
  return Buffer.concat(chunks);
});

const readBody = (request: HttpServerRequest.HttpServerRequest, limit: number) =>
  Effect.map(readBytes(request, limit), (bytes) => bytes.toString("utf8"));

/** A JSON body as `schema` reads it, for our own routes. */
export const readAs = <T, E>(
  request: HttpServerRequest.HttpServerRequest,
  schema: Schema.Codec<T, E>,
) =>
  Effect.flatMap(
    readBody(request, smallBody),
    Schema.decodeUnknownEffect(Schema.fromJsonString(schema)),
  );

/**
 * Reads a body the way ZenMoney's JSON parser does: only for a JSON content type, anything else
 * reads as an empty object (probe 036), and so does no body at all (probe 012).
 */
export const readJsonValue = Effect.fn("zenmoney.readJsonValue")(function* (
  request: HttpServerRequest.HttpServerRequest,
  limit: number,
) {
  const empty = {};
  const mediaType = (request.headers["content-type"] ?? "").split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json" && !mediaType?.endsWith("+json")) {
    return empty;
  }
  const text = yield* readBody(request, limit);
  if (text.trim() === "") {
    return empty;
  }
  return yield* Effect.try({ try: () => Json.parse(text), catch: () => new InvalidBody() });
});

/** `readJsonValue` for a route that takes an object: any other JSON value reads as an empty one (an array: probe 035). */
export const readJson = Effect.fn("zenmoney.readJson")(function* (
  request: HttpServerRequest.HttpServerRequest,
  limit: number,
) {
  const value = yield* readJsonValue(request, limit);
  const empty: Json.Members = {};
  return Json.isMembers(value) ? value : empty;
});

/**
 * The fields of an urlencoded body, as a form parser reads them: any other content type has
 * none (probe 221 sent an empty one).
 */
export const readForm = Effect.fn("zenmoney.readForm")(function* (
  request: HttpServerRequest.HttpServerRequest,
  limit: number,
) {
  const mediaType = (request.headers["content-type"] ?? "").split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/x-www-form-urlencoded") {
    return new URLSearchParams();
  }
  return new URLSearchParams(yield* readBody(request, limit));
});

/** The answer to a `readJson` failure. The 413 is ours: ZenMoney's is not recorded. */
export const bodyError = (
  error: BodyTooLarge | InvalidBody,
): HttpServerResponse.HttpServerResponse =>
  invalidRequest(error._tag === "BodyTooLarge" ? 413 : 400);
