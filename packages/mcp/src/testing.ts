// What the tests of the tools share: an in-memory engine Book over a synthetic dictionary with
// one user whose main currency is KZT, the clock at 2026-03-15 12:00 UTC, and an in-memory MCP
// client that calls tools the way a wire client does.
import { starter } from "@aqmoney/engine/account/starter.ts";
import type * as Json from "@aqmoney/engine/json/Json.ts";
import * as Suggest from "@aqmoney/engine/suggest/Suggest.ts";
import * as Documents from "@aqmoney/engine/sync/Documents.ts";
import * as Sync from "@aqmoney/engine/sync/Sync.ts";
import { assert } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as McpTest from "effect/ai/McpTest";
import * as TestClock from "effect/testing/TestClock";

import * as Mcp from "./Mcp.ts";
import * as Rates from "./Rates.ts";
import { instructions, layerTools, protocols, serverName } from "./server.ts";

/** The id the first user gets. */
export const user = 1_000_001;

export const request1 = "11111111-1111-4111-8111-111111111111";
export const request2 = "22222222-2222-4222-8222-222222222222";
export const request3 = "33333333-3333-4333-8333-333333333333";
export const request4 = "44444444-4444-4444-8444-444444444444";

/** The id of an object that does not exist. */
export const missing = "00000000-0000-4000-8000-00000000dead";

/** A value as an object; anything else reads as an empty one. */
export const members = (value: unknown): Json.Members =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};

export const list = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

export const data = (result: Json.Members) => list(result["data"]);

export const results = (result: Json.Members) => list(result["results"]).map(members);

/** A string property that must be one. */
export const text = (value: unknown): string => {
  assert.isString(value);
  return typeof value === "string" ? value : "";
};

const shared = [
  ["instrument", 643, { title: "Test rouble", shortTitle: "RUB", symbol: "R", rate: 1 }],
  ["instrument", 398, { title: "Test tenge", shortTitle: "KZT", symbol: "T", rate: 0.2 }],
  ["instrument", 840, { title: "Test dollar", shortTitle: "USD", symbol: "$", rate: 90 }],
  [
    "company",
    9001,
    {
      title: "Alpha Test Bank",
      fullTitle: "Alpha Test Bank JSC",
      countryCode: "KZ",
      deleted: false,
    },
  ],
  [
    "company",
    9002,
    { title: "Beta Savings Bank", fullTitle: null, countryCode: "RU", deleted: false },
  ],
  [
    "company",
    9003,
    { title: "Gamma Closed Bank", fullTitle: null, countryCode: "KZ", deleted: true },
  ],
] as const;

export const defaultRates: ReadonlyArray<readonly [number, Rates.History]> = [
  [
    840,
    [
      ["2026-01-01", 90],
      ["2026-03-01", 100],
    ],
  ],
  [398, [["2026-01-01", 0.2]]],
];

export interface SetupOptions {
  readonly keeper?: Documents.Keeper;
  readonly rates?: Layer.Layer<Rates.Rates>;
  readonly protocolVersion?: (typeof protocols)[number]["protocolVersion"];
  readonly extraInstruments?: ReadonlyArray<
    readonly [
      number,
      {
        readonly title: string;
        readonly shortTitle: string;
        readonly symbol: string;
        readonly rate: number;
      },
    ]
  >;
  readonly afterCall?: Effect.Effect<void, unknown>;
  /** Set `TestClock` to 2026-03-15 12:00 UTC (disable for `it.live` tests). */
  readonly setClock?: boolean;
}

/** Seeds an in-memory engine Book and opens an MCP client against it. */
export const makeClient = ({
  afterCall,
  extraInstruments = [],
  keeper = Documents.inMemory,
  protocolVersion = "2025-06-18",
  rates = Rates.layerInMemory(defaultRates),
  setClock = true,
}: SetupOptions = {}) => {
  const book = new Documents.Book();
  book.setDictionary([
    ...shared.map(
      ([kind, id, fields]) =>
        [kind, String(id), { id, ...fields, www: null, country: null, changed: 1 }] as const,
    ),
    ...extraInstruments.map(
      ([id, fields]) =>
        [
          "instrument",
          String(id),
          { id, ...fields, www: null, country: null, changed: 1 },
        ] as const,
    ),
  ]);
  const layer = Mcp.layer.pipe(
    Layer.provideMerge(Sync.layer),
    Layer.provide(Suggest.layerTagSuggester),
    Layer.provideMerge(Documents.layer(book, keeper)),
    Layer.provide(rates),
  );
  return Effect.gen(function* () {
    if (setClock) {
      yield* TestClock.setTime(Date.UTC(2026, 2, 15, 12));
    }
    const documents = yield* Documents.Documents;
    const sync = yield* Sync.Sync;
    // Seed the starter user (KZT, Russian categories matching the tool scenarios).
    yield* starter({ id: user, currency: 398, language: "ru" });

    const wire = yield* McpTest.makeClient(
      layerTools({
        caller: () => ({ user, space: user }),
        ...(afterCall !== undefined && { afterCall }),
      }),
      {
        name: serverName,
        version: "0.1.0",
        instructions,
        protocols,
        protocolVersion,
      },
    );

    /** Runs a tool: its result, or the text of its refusal. */
    const call = Effect.fnUntraced(function* (name: string, args: unknown) {
      const result = yield* wire.callTool({
        name,
        arguments: members(args),
      });
      const content = text(members(list(result.content)[0])["text"]);
      if (result.isError === true) {
        return { result: undefined, error: content, raw: content };
      }
      assert.isUndefined(result.structuredContent, `${name}: the result is sent once`);
      return { result: members(JSON.parse(content)), error: "", raw: content };
    });

    /** Runs a tool that must succeed. */
    const ok = Effect.fnUntraced(function* (name: string, args: unknown) {
      const { result, error } = yield* call(name, args);
      assert.strictEqual(error, "", name);
      return result ?? {};
    });

    /** Runs a tool that must refuse with a message containing `wanted`. */
    const bad = Effect.fnUntraced(function* (name: string, args: unknown, wanted: string) {
      const { error } = yield* call(name, args);
      assert.include(error, wanted, name);
    });

    /** The stored documents of a kind, as plain JSON rows. */
    const stored = Effect.fnUntraced(function* (kind: string) {
      const rows = yield* documents.ofKinds(user, [kind]);
      return rows.map((storedRow) => members(storedRow.row));
    });

    return {
      book,
      wire,
      call,
      ok,
      bad,
      stored,
      /** Opens an additional client on the same Book with another protocol revision. */
      connect: <Version extends (typeof protocols)[number]["protocolVersion"]>(version: Version) =>
        McpTest.makeClient(layerTools({ caller: () => ({ user, space: user }) }), {
          name: serverName,
          version: "0.1.0",
          instructions,
          protocols,
          protocolVersion: version,
        }).pipe(Effect.provide(layer)),
      /** Writes objects the way a diff client would. */
      push: (payload: Readonly<Record<string, ReadonlyArray<unknown>>>) => sync.push(user, payload),
      /** The sync engine's balance of an account. */
      balance: (id: string) =>
        Effect.map(
          stored("account"),
          (accounts) => accounts.find((a) => a["id"] === id)?.["balance"],
        ),
      /** The id of a category by its name. */
      category: Effect.fnUntraced(function* (name: string) {
        const categories = data(yield* ok("list_categories", {})).map(members);
        return text(categories.find((category) => category["name"] === name)?.["id"]);
      }),
      /** Creates one account and returns its id. */
      account: Effect.fnUntraced(function* (requestId: string, account: Json.Members) {
        const created = yield* ok("upsert_accounts", { requestId, accounts: [account] });
        return text(results(created)[0]?.["id"]);
      }),
      /** A card with 1000 KZT and a wallet with 50 USD. */
      fixture: Effect.gen(function* () {
        const created = results(
          yield* ok("upsert_accounts", {
            requestId: request1,
            accounts: [
              { name: "Card", type: "card", instrument: "KZT", openingAmount: 1000 },
              { name: "Wallet", type: "cash", instrument: "USD", openingAmount: 50 },
            ],
          }),
        );
        return { card: text(created[0]?.["id"]), wallet: text(created[1]?.["id"]) };
      }),
    };
  }).pipe(Effect.provide(layer));
};

export const client = Effect.suspend(() => makeClient());
export type Client = Effect.Success<typeof client>;
