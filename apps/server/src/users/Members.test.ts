// Shared access as a hostile client meets it (docs/internals/shared-access.md): every request is
// one a member could send by hand, and every check reads what the server stored or answered.
import { assert, describe, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as TestClock from "effect/testing/TestClock";

import * as Auth from "../auth/Auth.ts";
import * as Mcp from "../mcp/Mcp.ts";
import * as Sync from "../sync/Sync.ts";
import { layerServer, password, signUp } from "../oauth/testing.ts";

import type * as Json from "../json/Json.ts";

type Sent = Json.Members;
type Answer = Record<string, ReadonlyArray<Json.Members>>;

const ids = {
  general: "00000000-0000-4000-8000-0000000000a1",
  mine: "00000000-0000-4000-8000-0000000000a2",
  annas: "00000000-0000-4000-8000-0000000000a3",
  secretSpend: "00000000-0000-4000-8000-0000000000b1",
  transferOut: "00000000-0000-4000-8000-0000000000b2",
  shared: "00000000-0000-4000-8000-0000000000b3",
  intruder: "00000000-0000-4000-8000-0000000000b4",
  gift: "00000000-0000-4000-8000-0000000000b5",
  plan: "00000000-0000-4000-8000-0000000000c1",
};

const request = (method: "GET" | "POST" | "DELETE", path: string, token: string, body?: unknown) =>
  Effect.gen(function* () {
    const base = HttpClientRequest.make(method)(path).pipe(HttpClientRequest.bearerToken(token));
    const response = yield* HttpClient.execute(
      body === undefined ? base : HttpClientRequest.bodyJsonUnsafe(base, body),
    );
    const text = yield* response.text;
    return { status: response.status, text };
  });

/** The server's time, unix seconds; the clients here keep it too. */
const seconds = Effect.map(Clock.currentTimeMillis, (millis) => Math.floor(millis / 1000));

/** A write the client makes after what is stored. */
const later = Effect.map(seconds, (now) => now + 5);

/** One diff; the whole answer as its text and parsed. */
const diff = Effect.fnUntraced(function* (token: string, cursor: number, extra: Sent = {}) {
  const now = yield* seconds;
  const answer = yield* request("POST", "/v8/diff/", token, {
    serverTimestamp: cursor,
    currentClientTimestamp: now,
    ...extra,
  });
  assert.strictEqual(answer.status, 200, answer.text);
  const parsed: Answer & { serverTimestamp: number } = JSON.parse(answer.text);
  return { text: answer.text, body: parsed };
});

const byId = (answer: Answer, kind: string, id: string) =>
  answer[kind]?.find((item) => item["id"] === id);

const account = (id: string, user: number, role: number | null, startBalance = 0) => ({
  id,
  user,
  role,
  private: false,
  changed: 1,
  instrument: 643,
  title: `account ${id.slice(-2)}`,
  startBalance,
  balance: 0,
  type: "ccard",
  company: null,
  enableSMS: false,
  syncID: role === null ? null : ["4242"],
  archive: false,
  inBalance: true,
  creditLimit: 0,
  enableCorrection: false,
});

const transaction = (
  id: string,
  user: number,
  from: string,
  to: string,
  amount: number,
  words: string,
) => ({
  id,
  user,
  created: 1,
  changed: 1,
  incomeAccount: to,
  incomeInstrument: 643,
  income: from === to ? 0 : amount,
  outcomeAccount: from,
  outcomeInstrument: 643,
  outcome: amount,
  tag: null,
  merchant: null,
  payee: from === to ? words : null,
  comment: words,
  date: "2026-12-05",
  reminderMarker: null,
  incomeBankID: null,
  outcomeBankID: null,
  opIncome: null,
  opOutcome: null,
  opIncomeInstrument: null,
  opOutcomeInstrument: null,
  latitude: 43.25,
  longitude: 76.95,
  deleted: false,
});

/** A main user with one member, Anna, and their session tokens. */
const family = Effect.fnUntraced(function* (prefix: string) {
  yield* TestClock.adjust("1000 seconds");
  const auth = yield* Auth.Auth;
  yield* signUp(`${prefix}-main@example.com`);
  const main = Redacted.value((yield* auth.createToken(`${prefix}-main@example.com`)).token);
  const first = yield* diff(main, 0);
  const mainId = Number(first.body["user"]?.[0]?.["id"]);
  const added = yield* request("POST", "/v1/members", main, {
    email: `${prefix}-anna@example.com`,
    name: "Anna",
    password,
  });
  assert.strictEqual(added.status, 201, added.text);
  const annaId: number = JSON.parse(added.text).id;
  const anna = Redacted.value((yield* auth.createToken(`${prefix}-anna@example.com`)).token);
  return { main, mainId, anna, annaId };
});

/**
 * The main user's general account and personal account, an expense on the personal one, a
 * transfer from it to the general one, and an expense on the general one.
 */
const seeded = Effect.fnUntraced(function* (prefix: string) {
  const people = yield* family(prefix);
  const { main, mainId } = people;
  yield* diff(main, 0, {
    account: [account(ids.general, mainId, null, 100), account(ids.mine, mainId, mainId, 900)],
    transaction: [
      transaction(ids.secretSpend, mainId, ids.mine, ids.mine, 40, "secret-pharmacy"),
      transaction(ids.transferOut, mainId, ids.mine, ids.general, 25, "secret-reason"),
      transaction(ids.shared, mainId, ids.general, ids.general, 10, "groceries"),
    ],
  });
  return people;
});

describe("shared access", () => {
  it.layer(layerServer())("members", (it) => {
    it.effect("puts a member in the main user's space, under their own user", () =>
      Effect.gen(function* () {
        const { main, mainId, anna, annaId } = yield* family("space");
        const seen = yield* diff(anna, 0);
        const users = seen.body["user"] ?? [];
        // Each client's own user comes first: clients read it as the signed-in one.
        assert.deepStrictEqual(
          users.map((user) => user["id"]),
          [annaId, mainId],
        );
        const mains = (yield* diff(main, 0)).body["user"] ?? [];
        assert.deepStrictEqual(
          mains.map((user) => user["id"]),
          [mainId, annaId],
        );
        const own = users.find((user) => user["id"] === annaId);
        assert.strictEqual(own?.["parent"], mainId);
        // The main user's starter categories and debt account are Anna's too.
        assert.isAbove((seen.body["tag"] ?? []).length, 0);
        assert.strictEqual(seen.body["account"]?.[0]?.["type"], "debt");

        const listed = yield* request("GET", "/v1/members", anna);
        assert.deepStrictEqual(JSON.parse(listed.text), {
          user: annaId,
          members: [
            { id: mainId, name: "Test", email: "space-main@example.com", main: true },
            { id: annaId, name: "Anna", email: "space-anna@example.com", main: false },
          ],
        });
        assert.strictEqual((yield* request("GET", "/v1/members", main)).status, 200);
      }),
    );

    it.effect("shows a member nothing of another user's personal account but its name", () =>
      Effect.gen(function* () {
        const { anna, mainId } = yield* seeded("read");
        // forceFetch asks for everything; it gets no more than a full sync.
        const seen = yield* diff(anna, 0, { forceFetch: ["transaction", "account"] });
        assert.notInclude(seen.text, "secret");
        assert.notInclude(seen.text, "4242");
        assert.deepInclude(byId(seen.body, "account", ids.mine), {
          title: "account a2",
          role: mainId,
          balance: 0,
          startBalance: 0,
          syncID: null,
          inBalance: false,
        });
        assert.deepInclude(byId(seen.body, "account", ids.general), { balance: 115 });
        assert.isUndefined(byId(seen.body, "transaction", ids.secretSpend));
        assert.deepInclude(byId(seen.body, "transaction", ids.transferOut), {
          outcomeAccount: ids.mine,
          incomeAccount: ids.general,
          income: 25,
          comment: null,
          payee: null,
          latitude: null,
        });
        assert.deepInclude(byId(seen.body, "transaction", ids.shared), { comment: "groceries" });
      }),
    );

    it.effect("keeps an account general whose holder is nobody here", () =>
      Effect.gen(function* () {
        const { mainId, anna } = yield* seeded("stranger");
        // A role copied from a ZenMoney account names a ZenMoney user, not one of ours.
        const imported = "00000000-0000-4000-8000-0000000000a4";
        const sync = yield* Sync.Sync;
        yield* sync.push(mainId, { account: [account(imported, mainId, 424_242, 7)] });
        yield* diff(anna, 0, {
          account: [{ ...account(ids.general, mainId, 424_242, 100), changed: yield* later }],
        });
        const seen = yield* diff(anna, 0);
        // Anna's write of a holder who is nobody is not taken; the account stays general.
        assert.deepInclude(byId(seen.body, "account", ids.general), { role: null, balance: 115 });
        assert.deepInclude(byId(seen.body, "account", imported), { role: 424_242, balance: 7 });
      }),
    );

    it.effect("hides a member's personal account from the main user too", () =>
      Effect.gen(function* () {
        const { main, anna, annaId } = yield* family("mine");
        yield* diff(anna, 0, {
          account: [account(ids.annas, annaId, annaId, 50)],
          transaction: [
            transaction(ids.gift, annaId, ids.annas, ids.annas, 20, "secret-gift-for-main"),
          ],
        });
        const seen = yield* diff(main, 0);
        assert.notInclude(seen.text, "secret");
        assert.deepInclude(byId(seen.body, "account", ids.annas), { balance: 0, user: annaId });
        // Anna sees her own in full, and that she entered it.
        const own = yield* diff(anna, 0);
        assert.deepInclude(byId(own.body, "account", ids.annas), { balance: 30 });
        assert.deepInclude(byId(own.body, "transaction", ids.gift), {
          user: annaId,
          comment: "secret-gift-for-main",
        });
      }),
    );

    it.effect("ignores every write of a member to another user's personal account", () =>
      Effect.gen(function* () {
        const { main, mainId, anna, annaId } = yield* seeded("write");
        const before = yield* diff(main, 0);
        const stamp = yield* later;
        yield* diff(anna, 0, {
          // Rename it, make it general or hers, and empty its balance.
          account: [
            { ...account(ids.mine, mainId, null, 0), title: "mine now", changed: stamp },
            { ...account(ids.mine, annaId, annaId, 0), changed: stamp },
          ],
          transaction: [
            // Rewrite the hidden expense by its id, even moved onto an account she sees.
            {
              ...transaction(ids.secretSpend, annaId, ids.general, ids.general, 1, "x"),
              changed: stamp,
            },
            // Edit the transfer she was shown blanked.
            {
              ...transaction(ids.transferOut, annaId, ids.mine, ids.general, 1, "x"),
              changed: stamp,
            },
            // Spend from the personal account, or move money out of it.
            transaction(ids.intruder, annaId, ids.mine, ids.mine, 5, "intruder"),
            transaction(ids.plan, annaId, ids.mine, ids.general, 500, "intruder"),
          ],
          reminder: [
            {
              id: ids.plan,
              user: annaId,
              changed: stamp,
              incomeAccount: ids.mine,
              outcomeAccount: ids.mine,
              incomeInstrument: 643,
              outcomeInstrument: 643,
              income: 0,
              outcome: 5,
              tag: null,
              merchant: null,
              payee: "intruder",
              comment: null,
              notify: false,
              startDate: "2026-12-01",
              endDate: null,
              interval: "month",
              step: 1,
              points: [0],
            },
          ],
          // Change the main user's settings.
          user: [{ ...before.body["user"]?.[0], monthStartDay: 15, changed: stamp }],
        });
        yield* diff(anna, 0, {
          deletion: [
            { object: "transaction", id: ids.secretSpend, stamp, user: annaId },
            { object: "transaction", id: ids.transferOut, stamp, user: annaId },
            { object: "account", id: ids.mine, stamp, user: annaId },
          ],
        });
        const after = yield* diff(main, 0);
        assert.notInclude(after.text, "intruder");
        for (const [kind, id] of [
          ["account", ids.mine],
          ["transaction", ids.secretSpend],
          ["transaction", ids.transferOut],
        ] as const) {
          assert.deepStrictEqual(byId(after.body, kind, id), byId(before.body, kind, id));
        }
        const mainUser = (after.body["user"] ?? []).find((user) => user["id"] === mainId);
        assert.strictEqual(mainUser?.["monthStartDay"], 1);
      }),
    );

    it.effect("lets a member transfer into a personal account, read-only once made", () =>
      Effect.gen(function* () {
        const { main, anna, annaId } = yield* seeded("transfer");
        yield* diff(anna, 0, {
          transaction: [transaction(ids.gift, annaId, ids.general, ids.mine, 30, "for you")],
        });
        const seen = yield* diff(main, 0);
        assert.deepInclude(byId(seen.body, "transaction", ids.gift), {
          user: annaId,
          comment: "for you",
        });
        assert.deepInclude(byId(seen.body, "account", ids.mine), { balance: 865 });
        yield* diff(anna, 0, {
          transaction: [
            {
              ...transaction(ids.gift, annaId, ids.general, ids.mine, 3000, "for you"),
              changed: yield* later,
            },
          ],
        });
        const after = yield* diff(main, 0);
        assert.deepInclude(byId(after.body, "transaction", ids.gift), { outcome: 30 });
      }),
    );

    it.effect("withdraws from a member's device what becomes personal to another", () =>
      Effect.gen(function* () {
        const { main, mainId, anna } = yield* seeded("withdraw");
        const before = yield* diff(anna, 0);
        assert.isDefined(byId(before.body, "transaction", ids.shared));
        yield* TestClock.adjust("10 seconds");
        yield* diff(main, 0, {
          account: [
            {
              ...account(ids.general, mainId, mainId, 100),
              changed: yield* later,
            },
          ],
        });
        const next = yield* diff(anna, before.body.serverTimestamp);
        assert.notInclude(next.text, "groceries");
        assert.deepInclude(byId(next.body, "account", ids.general), { balance: 0 });
        const withdrawn = (next.body["deletion"] ?? []).map((item) => item["id"]);
        assert.includeMembers(withdrawn, [ids.shared]);
      }),
    );

    it.effect("keeps member management, restores, imports and banks to the main user", () =>
      Effect.gen(function* () {
        const { anna, mainId, annaId } = yield* family("main-only");
        const refusals = [
          yield* request("POST", "/v1/members", anna, {
            email: "x@example.com",
            name: "X",
            password,
          }),
          yield* request("DELETE", `/v1/members/${annaId}`, anna, { accounts: "general" }),
          yield* request("POST", `/v1/members/${annaId}/password`, anna, { password }),
          yield* request("POST", "/v1/import/backup", anna, {}),
          yield* request("POST", "/v1/import/zenmoney", anna, { token: "t" }),
          yield* request("GET", "/v1/banks/connections", anna),
        ];
        for (const refusal of refusals) {
          assert.deepStrictEqual(refusal, { status: 403, text: '{"error":"main_user_only"}' });
        }
        // The main user is nobody's member to remove.
        const { main } = yield* family("main-only-2");
        const self = yield* request("DELETE", `/v1/members/${mainId}`, main, { accounts: "main" });
        assert.strictEqual(self.status, 404);
      }),
    );

    it.effect("removes a member, disposing of their personal accounts as asked", () =>
      Effect.gen(function* () {
        const { main, mainId, anna, annaId } = yield* family("remove");
        yield* diff(anna, 0, {
          account: [account(ids.annas, annaId, annaId, 50)],
          transaction: [transaction(ids.gift, annaId, ids.annas, ids.annas, 20, "hers")],
        });
        const removed = yield* request("DELETE", `/v1/members/${annaId}`, main, {
          accounts: "main",
        });
        assert.strictEqual(removed.status, 204, removed.text);
        assert.strictEqual((yield* request("GET", "/v1/members", anna)).status, 401);
        const seen = yield* diff(main, 0);
        assert.deepInclude(byId(seen.body, "account", ids.annas), { role: mainId, balance: 30 });
        // What she entered still names her.
        assert.deepInclude(byId(seen.body, "transaction", ids.gift), {
          user: annaId,
          comment: "hers",
        });
        assert.isDefined((seen.body["user"] ?? []).find((user) => user["id"] === annaId));
      }),
    );

    it.effect("ends a member's sessions when the main user resets their password", () =>
      Effect.gen(function* () {
        const { main, anna, annaId } = yield* family("password");
        const reset = yield* request("POST", `/v1/members/${annaId}/password`, main, {
          password: "another long password",
        });
        assert.strictEqual(reset.status, 204, reset.text);
        assert.strictEqual((yield* request("GET", "/v1/members", anna)).status, 401);
      }),
    );

    it.effect("gives MCP tools the member's view and refuses their writes", () =>
      Effect.gen(function* () {
        const { mainId, annaId } = yield* seeded("mcp");
        const mcp = yield* Mcp.Mcp;
        const caller = { user: annaId, space: mainId };
        const listed = yield* mcp.call(caller, "list_transactions", {});
        assert.isFalse(listed.isError, listed.text);
        assert.notInclude(listed.text, "secret");
        assert.include(listed.text, "groceries");
        const accounts = yield* mcp.call(caller, "list_accounts", {});
        assert.notInclude(accounts.text, "900");
        const renamed = yield* mcp.call(caller, "upsert_accounts", {
          accounts: [{ id: ids.mine, name: "mine now" }],
        });
        assert.isTrue(renamed.isError, renamed.text);
        const own = yield* mcp.call({ user: mainId, space: mainId }, "list_accounts", {});
        assert.notInclude(own.text, "mine now");
      }),
    );
  });
});
