import { assert, it } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import * as RateLimiter from "./RateLimiter.ts";

const layerLimiter = RateLimiter.layer.pipe(
  Layer.provide(
    Layer.succeed(ServerConfig.ServerConfig, {
      host: "127.0.0.1",
      port: 0,
      publicUrl: "http://localhost",
      dbPath: ":memory:",
      authSecret: Redacted.make("unused"),
      webOrigins: [],
      signUp: false,
      ipHeader: Option.none(),
      rateBurst: 2,
      rateEvery: Duration.millis(500),
      ratesEvery: Duration.zero,
      zenPlugins: "",
      banksKey: Option.none(),
    }),
  ),
);

it.effect("allows a burst per user and one more request per interval", () =>
  Effect.gen(function* () {
    const limiter = yield* RateLimiter.RateLimiter;
    assert.deepStrictEqual(
      [yield* limiter.allow(1), yield* limiter.allow(1), yield* limiter.allow(1)],
      [true, true, false],
    );
    // Another user has a bucket of their own.
    assert.isTrue(yield* limiter.allow(2));
    yield* TestClock.adjust("500 millis");
    assert.deepStrictEqual([yield* limiter.allow(1), yield* limiter.allow(1)], [true, false]);
  }).pipe(Effect.provide(layerLimiter)),
);
