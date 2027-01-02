import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import { newAccountKey } from "../vault/accountKey.ts";
import { Api } from "../vault/api.ts";
import { randomBytes } from "../vault/primitives.ts";
import { OpenAccount } from "./OpenAccount.ts";

it.effect("withClock observes updates to api.ahead dynamically", () =>
  Effect.gen(function* () {
    const api = new Api("http://127.0.0.1:1", newAccountKey());
    const account = yield* Effect.promise(() =>
      OpenAccount.reopen(api, {
        place: {
          member: 1,
          owner: true,
          epoch: 1,
          members: [1],
          keyring: {
            vault: "00000000-0000-4000-8000-000000000001",
            epoch: 1,
            key: randomBytes(32),
          },
        },
        entries: [],
        shared: undefined,
      }),
    );
    try {
      const [first, second] = yield* account.withClock(
        Effect.gen(function* () {
          api.ahead = 10_000;
          const t1 = yield* Clock.currentTimeMillis;
          api.ahead = 60_000;
          const t2 = yield* Clock.currentTimeMillis;
          return [t1, t2] as const;
        }),
      );
      assert.strictEqual(second - first, 50_000);
    } finally {
      yield* Effect.promise(() => account.close());
    }
  }),
);
