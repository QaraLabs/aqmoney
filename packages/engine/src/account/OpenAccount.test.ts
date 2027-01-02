import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import { afterEach, expect, vi } from "vite-plus/test";

import { memoryServer } from "../testing.ts";
import { newAccountKey } from "../vault/accountKey.ts";
import { Api } from "../vault/api.ts";
import { randomBytes } from "../vault/primitives.ts";
import { zenmoneyAccount } from "../zenmoney/testing.ts";
import { OpenAccount } from "./OpenAccount.ts";

afterEach(() => vi.unstubAllGlobals());

const titles = (account: OpenAccount, wanted: string) =>
  account.copy().put.flatMap(([kind, , row]) => (kind === wanted ? [String(row["title"])] : []));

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
          sealed: "",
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

it("starts with a copy of a ZenMoney account in one entry, and stays empty when that fails", async () => {
  const server = memoryServer();
  const api = new Api(server.url, newAccountKey(), { fetch: server.fetch });
  const account = await OpenAccount.create(api);
  const start = { currency: 643, language: "en", zenmoneyToken: "zenmoney-secret" } as const;

  vi.stubGlobal("fetch", async () => new Response("Unauthorized", { status: 401 }));
  await expect(account.start(start)).rejects.toMatchObject({ code: "zenmoney_token_rejected" });
  await expect(account.start({ ...start, zenmoneyToken: undefined, backup: {} })).rejects.toThrow(
    "invalid_backup",
  );
  assert.isTrue(account.empty);
  assert.deepStrictEqual(account.copy().put, []);
  assert.isTrue((await OpenAccount.signIn(api)).empty);

  vi.stubGlobal("fetch", async () => Response.json(zenmoneyAccount));
  await account.start(start);
  const [vault] = server.vaults.values();
  assert.strictEqual(vault?.entries.length, 1);
  const again = await OpenAccount.signIn(api);
  assert.deepStrictEqual(titles(again, "tag"), ["Imported"]);
  assert.deepStrictEqual(titles(again, "account").toSorted(), ["Debt", "Wallet"]);
});
