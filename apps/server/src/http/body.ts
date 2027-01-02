// The body of a request, read no further than the route allows.
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";

/** For a body of JSON: a login, a record, the email and password of an account to move. */
const maxJson = 1 << 20;

/** The body is over the limit. */
export class BodyTooLarge extends Schema.TaggedError<BodyTooLarge>()("BodyTooLarge", {
  limit: Schema.Number,
}) {
  override get message(): string {
    return `The request body is over ${this.limit} bytes`;
  }
}

/** The body is not what the route reads, or the client went away. */
export class InvalidBody extends Schema.TaggedError<InvalidBody>()("InvalidBody", {}) {
  override get message(): string {
    return "The request body is not valid";
  }
}

/** The whole body; fails as soon as it passes `limit` bytes. */
export const readBytes = Effect.fn("body.readBytes")(function* (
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

/** A JSON body as `schema` reads it. */
export const readAs = <T, E>(
  request: HttpServerRequest.HttpServerRequest,
  schema: Schema.Codec<T, E>,
) =>
  Effect.flatMap(readBytes(request, maxJson), (bytes) =>
    Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(bytes.toString("utf8")),
  );
