import { assert, it } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import * as RateLimiter from "./RateLimiter.ts";

const layerLimiter = RateLimiter.layer.pipe(
  Layer.provide(
    Layer.succeed(ServerConfig.ServerConfig, {
      host: "127.0.0.1",
      port: 0,
      dbPath: ":memory:",
      oldSecret: Option.none(),
      webOrigins: [],
      signUp: false,
      ipHeader: Option.none(),
      rateBurst: 2,
      rateEvery: Duration.millis(500),
      ratesEvery: Duration.zero,
    }),
  ),
);

it.effect("allows a burst per login and one more request per interval", () =>
  Effect.gen(function* () {
    const limiter = yield* RateLimiter.RateLimiter;
    assert.deepStrictEqual(
      [yield* limiter.allow("1"), yield* limiter.allow("1"), yield* limiter.allow("1")],
      [true, true, false],
    );
    // Another login has a bucket of its own.
    assert.isTrue(yield* limiter.allow("2"));
    yield* TestClock.adjust("500 millis");
    assert.deepStrictEqual([yield* limiter.allow("1"), yield* limiter.allow("1")], [true, false]);
  }).pipe(Effect.provide(layerLimiter)),
);
