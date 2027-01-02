import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as Json from "../json/Json.ts";

/** ZenMoney refused the token. */
export class TokenRejected extends Schema.TaggedError<TokenRejected>()("TokenRejected", {}) {
  override get message(): string {
    return "ZenMoney refused the token";
  }
}

/** ZenMoney refused what was sent to it. */
export class ZenMoneyRejected extends Schema.TaggedError<ZenMoneyRejected>()("ZenMoneyRejected", {
  /** ZenMoney's own words: they name the object and the property. For the caller, not for a log. */
  detail: Schema.optionalKey(Schema.String),
}) {
  override get message(): string {
    return "ZenMoney refused the request";
  }
}

/**
 * ZenMoney gave no usable answer: the request failed, the answer is not a diff, or it is over the
 * size limit.
 */
export class ZenMoneyUnavailable extends Schema.TaggedError<ZenMoneyUnavailable>()(
  "ZenMoneyUnavailable",
  { reason: Schema.Literals(["request", "response", "size"]) },
) {
  override get message(): string {
    return "No answer from ZenMoney";
  }
}

const Rows = Schema.optionalKey(Schema.Array(Schema.Record(Schema.String, Schema.Unknown)));

/**
 * What is read of ZenMoney's answer, parsed with `Json.parse`. Only the shape is checked: every
 * object goes through the sync engine before it is stored.
 */
export const Diff = Schema.Struct({
  serverTimestamp: Json.Int,
  deletion: Rows,
  instrument: Rows,
  user: Rows,
  account: Rows,
  tag: Rows,
  merchant: Rows,
  reminder: Rows,
  reminderMarker: Rows,
  transaction: Rows,
  budget: Rows,
});
export type Diff = typeof Diff.Type;

const Refusal = Schema.Struct({ error: Schema.Struct({ message: Schema.String }) });

/** ZenMoney's own API, called on behalf of one of its users. */
export class ZenMoneyClient extends Context.Service<
  ZenMoneyClient,
  {
    /**
     * One request to ZenMoney's diff. The token goes into the request's Authorization header and
     * nowhere else; no failure carries it, the request or the answer.
     */
    readonly diff: (
      token: Redacted.Redacted<string>,
      request: Json.Members,
    ) => Effect.Effect<Diff, TokenRejected | ZenMoneyRejected | ZenMoneyUnavailable>;
  }
>()("aqmoney/engine/zenmoney/ZenMoneyClient") {}

const url = "https://api.zenmoney.ru/v8/diff/";
const requestTimeout = Duration.seconds(120);
/** A full account fits in this; ZenMoney's own limit is not recorded. */
const maxBody = 64 << 20;

const read = <A, I>(schema: Schema.Codec<A, I>, text: string) =>
  Effect.try({ try: () => Json.parse(text), catch: () => undefined }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(schema)),
  );

const make = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient;

  return ZenMoneyClient.of({
    diff: Effect.fn("ZenMoneyClient.diff")(function* (token, request) {
      const { status, text } = yield* Effect.gen(function* () {
        const response = yield* client.execute(
          HttpClientRequest.post(url).pipe(
            HttpClientRequest.bearerToken(token),
            HttpClientRequest.bodyText(Json.stringify(request), "application/json"),
          ),
        );
        let size = 0;
        const text = yield* response.stream.pipe(
          Stream.mapEffect((chunk) => {
            size += chunk.length;
            return size > maxBody
              ? Effect.fail(new ZenMoneyUnavailable({ reason: "size" }))
              : Effect.succeed(chunk);
          }),
          Stream.decodeText(),
          Stream.mkString,
        );
        return { status: response.status, text };
      }).pipe(
        Effect.scoped,
        Effect.timeout(requestTimeout),
        // The client's own error is dropped: it holds the request, and the request the token.
        Effect.mapError((error) =>
          error._tag === "ZenMoneyUnavailable"
            ? error
            : new ZenMoneyUnavailable({ reason: "request" }),
        ),
      );
      if (status === 401 || status === 403) {
        return yield* new TokenRejected();
      }
      if (status >= 400 && status < 500 && status !== 429) {
        const refusal = yield* Effect.option(read(Refusal, text));
        return yield* new ZenMoneyRejected(
          Option.match(refusal, {
            onNone: () => ({}),
            onSome: ({ error }) => ({ detail: error.message }),
          }),
        );
      }
      if (status < 200 || status >= 300) {
        return yield* new ZenMoneyUnavailable({ reason: "request" });
      }
      return yield* read(Diff, text).pipe(
        Effect.mapError(() => new ZenMoneyUnavailable({ reason: "response" })),
      );
    }),
  });
});

export const layer = Layer.effect(ZenMoneyClient, make);
