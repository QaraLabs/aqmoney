// The public data every account is read with: the currencies and countries, and the history of a currency's rate. It is
// the same for everyone and needs no login, so that asking for it says nothing about the one who asks.
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Dictionary from "./Dictionary.ts";

const decodeId = Schema.decodeUnknownEffect(
  Schema.NumberFromString.pipe(Schema.check(Schema.isInt())),
);

/** New rates come every six hours. */
const headers = { "Cache-Control": "public, max-age=3600" };

const internal = (operation: string) =>
  Effect.as(
    Effect.logError("Dictionary request failed", { operation }),
    HttpServerResponse.jsonUnsafe({ error: "internal_error" }, { status: 500 }),
  );

const notAllowed = () =>
  HttpServerResponse.jsonUnsafe({ error: "method_not_allowed" }, { status: 405 });

// Every method, so the CORS middleware meets the preflight that `If-None-Match` needs.
export const layerRoutes = Layer.mergeAll(
  HttpRouter.add(
    "*",
    "/v1/dictionary",
    Effect.fnUntraced(
      function* (request) {
        if (request.method !== "GET") {
          return notAllowed();
        }
        const dictionary = yield* Dictionary.Dictionary;
        const { etag, text } = yield* dictionary.document;
        return request.headers["if-none-match"] === etag
          ? HttpServerResponse.empty({ status: 304, headers: { ...headers, ETag: etag } })
          : HttpServerResponse.text(text, {
              contentType: "application/json; charset=utf-8",
              headers: { ...headers, ETag: etag },
            });
      },
      Effect.catchTag("DatabaseError", ({ operation }) => internal(operation)),
    ),
  ),
  HttpRouter.add(
    "*",
    "/v1/rates/:id",
    Effect.fnUntraced(
      function* (request) {
        if (request.method !== "GET") {
          return notAllowed();
        }
        const { id } = yield* HttpRouter.params;
        const dictionary = yield* Dictionary.Dictionary;
        const rates = yield* dictionary.history(yield* decodeId(id));
        return HttpServerResponse.jsonUnsafe({ rates }, { headers });
      },
      Effect.catchTags({
        SchemaError: () =>
          Effect.succeed(
            HttpServerResponse.jsonUnsafe({ error: "invalid_request" }, { status: 400 }),
          ),
        DatabaseError: ({ operation }) => internal(operation),
      }),
    ),
  ),
);
