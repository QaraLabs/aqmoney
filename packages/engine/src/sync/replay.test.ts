import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";

import * as Json from "../json/Json.ts";
import { probes, probeTags, probeUser } from "../probes.ts";
import type { Probe } from "../probes.ts";
import * as Documents from "./Documents.ts";
import * as Entities from "./entities.ts";
import * as Sync from "./Sync.ts";
import * as TagSuggester from "./TagSuggester.ts";

// The test account existed before the recordings. Its rows that the recordings touch are rebuilt
// here from what they show of them (synthetic titles; ids and amounts as recorded).
const debtAccount = "a36d2ffc-0eab-48c3-a43f-583d86384cc6";
const seedCard = "5eed0000-0000-4000-8000-000000000001";
const seedTransaction = "5eed0000-0000-4000-8000-000000000002";
const seedTime = 1_796_000_000;
const ruble = 2;

/** The first object a probe's JSON holds under `key`, or all of them. */
const rowsOf = (value: unknown, key: string): ReadonlyArray<unknown> => {
  const rows = Json.isMembers(value) ? value[key] : undefined;
  return Array.isArray(rows) ? rows : [];
};

const seed = Effect.fn("replay.seed")(function* (
  probes: ReadonlyArray<Probe>,
  book: Documents.Book,
) {
  const documents = yield* Documents.Documents;
  const put = <T extends { readonly changed?: number }, E extends Json.Members>(
    space: number,
    kind: Entities.Kind,
    id: string,
    schema: Schema.Codec<T, E>,
    value: T,
  ) =>
    Effect.flatMap(Schema.encodeEffect(schema)(value), (encoded) => {
      const row = Json.toPlain(encoded);
      if (space === Documents.shared) {
        return Effect.sync(() => book.setDictionary([[kind, id, row]]));
      }
      return documents.put(space, kind, id, value.changed ?? seedTime, row);
    });

  // ZenMoney's instrument ids, not the ISO ones the server seeds.
  yield* put(Documents.shared, "instrument", "2", Entities.Instrument, {
    id: ruble,
    title: "Test ruble",
    shortTitle: "RUB",
    symbol: "₽",
    rate: 1,
    changed: seedTime,
  });
  yield* put(Documents.shared, "instrument", "1", Entities.Instrument, {
    id: 1,
    title: "Test dollar",
    shortTitle: "USD",
    symbol: "$",
    rate: 83.2502,
    changed: seedTime,
  });

  // The user as the "user-restore" probe leaves it.
  const restored = probes
    .filter((probe) => probe.file.includes("user-restore"))
    .flatMap((probe) => rowsOf(probe.body, "user"))
    .at(-1);
  const user = yield* Schema.decodeUnknownEffect(Entities.User)(restored);
  yield* put(probeUser, "user", String(probeUser), Entities.User, { ...user, changed: seedTime });

  for (const [id, title] of Object.entries(probeTags)) {
    yield* put(probeUser, "tag", id, Entities.Tag, {
      ...Entities.newTag,
      id,
      user: probeUser,
      changed: seedTime,
      title,
      showOutcome: true,
      budgetOutcome: true,
    });
  }

  // The budgets the "forceFetch-budget" probe found.
  const found = probes
    .filter((probe) => probe.file.includes("forceFetch-budget"))
    .flatMap((probe) => rowsOf(probe.answer, "budget"));
  for (const row of found) {
    const budget = yield* Schema.decodeUnknownEffect(Entities.Budget)(row);
    yield* put(probeUser, "budget", Entities.budgetKey(budget), Entities.Budget, budget);
  }

  const account = {
    ...Entities.newAccount,
    user: probeUser,
    changed: seedTime,
    instrument: ruble,
    creditLimit: 0n,
  };
  yield* put(probeUser, "account", debtAccount, Entities.Account, {
    ...account,
    id: debtAccount,
    title: "Долги",
    balance: -7_000_000n,
    type: "debt",
    enableCorrection: true,
  });
  yield* put(probeUser, "account", seedCard, Entities.Account, {
    ...account,
    id: seedCard,
    title: "Seed card",
    balance: 7_000_000n,
    type: "ccard",
    inBalance: true,
  });
  yield* put(probeUser, "transaction", seedTransaction, Entities.Transaction, {
    ...Entities.newTransaction,
    id: seedTransaction,
    user: probeUser,
    date: "2026-11-01",
    income: 7_000_000n,
    outcome: 7_000_000n,
    changed: seedTime,
    incomeInstrument: ruble,
    outcomeInstrument: ruble,
    created: seedTime,
    incomeAccount: seedCard,
    outcomeAccount: debtAccount,
  });
});

// The tags ZenMoney's own /v8/suggest/ answered for these payees while the diff probes were
// recorded (its probes 002-015, 169, 170), so a diff's use of a suggestion is tested apart from
// any suggestion model.
const recordedSuggestions = new Map(
  Object.entries({
    mcdonalds: "f1ec504e-4a51-4095-a945-a2c690b525fc",
    magnum: "33a04840-250b-4e33-8fb2-baee753b6634",
    "magnum cash&carry almaty kz": "b1e7546b-40fd-41dc-8775-8884a0cd0461",
    "zzqx unknown shop": "b1e7546b-40fd-41dc-8775-8884a0cd0461",
    "qqzzxx-no-such-place": "f1ec504e-4a51-4095-a945-a2c690b525fc",
    netflix: "a89e6b4a-e6aa-4a63-ac7b-4a29b31ae680",
    "aqprobe zorblat cafe": "f1ec504e-4a51-4095-a945-a2c690b525fc",
    "aqprobe zorblat cafe almaty": "f1ec504e-4a51-4095-a945-a2c690b525fc",
    "aqprobe pad": "f1ec504e-4a51-4095-a945-a2c690b525fc",
    "aqprobe unk mk": "b1e7546b-40fd-41dc-8775-8884a0cd0461",
  }),
);

const layerSuggester = Layer.succeed(
  TagSuggester.TagSuggester,
  TagSuggester.TagSuggester.of({
    suggest: (_space, { payee, originalPayee }) =>
      Effect.succeed(
        recordedSuggestions.get(payee.toLowerCase()) ??
          recordedSuggestions.get(originalPayee.toLowerCase()),
      ),
  }),
);

// The probes use inclusive seconds. Writes that kept changed (211, 294) and
// removals without tombstones were invisible to the next ZenMoney pull.
const replayLayer = (book: Documents.Book) => {
  const store = Documents.make(book, Documents.inMemory);
  const recorded = Documents.Documents.of({
    ...store,
    cursor: Effect.map(Clock.currentTimeMillis, (ms) => Math.floor(ms / 1000)),
    changedSince: (space, since, forced) =>
      Effect.map(store.changedSince(space, 0, []), (rows) =>
        rows.filter(({ kind, changed }) => changed >= since || forced.includes(kind)),
      ),
    tombstonesSince: (_space, since) =>
      Effect.sync(() => book.copy().tombstones.filter(({ stamp }) => stamp >= since)),
  });
  return Sync.layer.pipe(
    Layer.provide(layerSuggester),
    Layer.provideMerge(Layer.succeed(Documents.Documents, recorded)),
  );
};

/** The server's time while it answered: the answer's own, else a few seconds after the client's. */
const clockFor = (probe: Probe): number => {
  const answered = Json.isMembers(probe.answer)
    ? Json.integer(probe.answer["serverTimestamp"])
    : undefined;
  if (answered !== undefined && answered > 0) {
    return answered;
  }
  const client = Json.isMembers(probe.body)
    ? Json.integer(probe.body["currentClientTimestamp"])
    : undefined;
  return client !== undefined && client > 0 ? client + 6 : 1_796_495_376;
};

const show = (value: unknown) => (typeof value === "string" ? value : Json.stringify(value));

/** What identifies a row of a response: its id (with the tombstone's object), or a budget's key. */
const rowKey = (row: unknown, index: number): string => {
  if (!Json.isMembers(row)) {
    return String(index);
  }
  if ("id" in row) {
    return `${show(row["object"] ?? "")}${show(row["id"])}`;
  }
  if ("date" in row) {
    return `${show(row["tag"])}#${show(row["date"])}`;
  }
  return String(index);
};

// The service took its clock more than once. In these five answers the
// account cascade continued for up to 13 seconds after serverTimestamp.
const slowCascades = new Set(["231", "313", "314", "326", "329"]);

const normalize = (file: string, got: Json.Members, want: unknown): Json.Members => {
  if (!Json.isMembers(want)) {
    return got;
  }
  return Object.fromEntries(
    Object.entries(got).map(([name, actual]) => {
      const expected = want[name];
      if (!Array.isArray(actual) || !Array.isArray(expected)) {
        return [name, actual];
      }
      // Lists have no prescribed row order. Preserve property order at every level.
      const order = new Map(expected.map((row, index) => [rowKey(row, index), index]));
      const rows: Array<unknown> = [...actual];
      rows.sort((a, b) => (order.get(rowKey(a, 0)) ?? -1) - (order.get(rowKey(b, 0)) ?? -1));
      return [
        name,
        rows.map((row, index) => {
          const recorded: unknown = expected[index];
          if (!Json.isMembers(row) || !Json.isMembers(recorded)) {
            return row;
          }
          const adjusted = { ...row };
          for (const key of ["changed", "stamp"]) {
            const value = row[key];
            const target = Json.integer(recorded[key]);
            const tolerance = key === "stamp" && slowCascades.has(file.slice(0, 3)) ? 13 : 7;
            if (
              typeof value === "number" &&
              target !== undefined &&
              Math.abs(value - target) <= tolerance
            ) {
              adjusted[key] = target;
            }
          }
          return adjusted;
        }),
      ];
    }),
  );
};

it.effect("answers the recorded ZenMoney diffs in protocol key order", () => {
  const book = new Documents.Book();
  return Effect.gen(function* () {
    const fixtures = probes("diff");
    assert.lengthOf(fixtures, 289);
    const documents = yield* Documents.Documents;
    const sync = yield* Sync.Sync;
    yield* documents.transaction(seed(fixtures, book));
    const caller = { user: probeUser, space: probeUser };
    for (const probe of fixtures) {
      yield* TestClock.setTime(clockFor(probe) * 1000);
      if (!Json.isMembers(probe.body)) {
        return yield* Effect.die(probe.file);
      }
      const got = yield* sync.diff(caller, probe.body).pipe(
        Effect.catchTags({
          ValidationError: ({ details, message }) =>
            Effect.succeed({
              error: { ...(details && { details }), code: "validationError", message },
            }),
          ServerError: () =>
            Effect.succeed({
              error: {
                message:
                  "Server inner error. Try again after some time. If error occurs again please connect Zenmoney support service.",
                code: "serverError",
              },
            }),
        }),
      );
      assert.strictEqual(
        JSON.stringify(normalize(probe.file, got, probe.answer)),
        JSON.stringify(probe.answer),
        probe.file,
      );
    }
  }).pipe(Effect.provide(replayLayer(book)));
});
