// Replays the requests recorded against ZenMoney (testdata/probes) in order, against a fresh
// server at the recorded times, and compares status, headers and bodies, key order included, with
// what ZenMoney answered.
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import type * as Headers from "effect/http/Headers";
import * as TestClock from "effect/testing/TestClock";

import * as Json from "../json/Json.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
import { layerApi, layerHttp, layerZenMoney } from "../server.ts";
import {
  layerConfig,
  layerProbeAuth,
  loadProbes,
  probeTags,
  probeUser,
  seedProbeUser,
  sendProbe,
} from "../testing.ts";
import type { Probe } from "../testing.ts";
import * as Documents from "./Documents.ts";
import * as Entities from "./entities.ts";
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

const seed = Effect.fn("replay.seed")(function* (probes: ReadonlyArray<Probe>) {
  const documents = yield* Documents.Documents;
  const put = <T extends { readonly changed?: number }, E>(
    space: number,
    kind: Entities.Kind,
    id: string,
    schema: Schema.Codec<T, E>,
    value: T,
  ) =>
    Effect.flatMap(Schema.encodeEffect(schema)(value), (encoded) =>
      documents.put(space, kind, id, value.changed ?? seedTime, Json.stringify(encoded)),
    );

  yield* seedProbeUser;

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

/**
 * The server without the dictionary seed (the recordings carry ZenMoney's ids), with the recorded
 * token as its only session. `publicUrl` is ZenMoney's, for the 401 realm.
 */
const layerServer = layerHttp.pipe(
  // The routes of the import need it; no recording calls them, so its HttpClient is never used.
  Layer.provide(layerZenMoney),
  Layer.provideMerge(layerApi),
  Layer.provide(Layer.mergeAll(layerProbeAuth, layerSuggester)),
  Layer.provideMerge(NodeDatabase.layer),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig("https://api.zenmoney.ru")),
  Layer.provideMerge(NodeServices.layer),
);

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

const comparedHeaders = [
  "Content-Type",
  "Access-Control-Allow-Origin",
  "Access-Control-Allow-Methods",
  "Access-Control-Allow-Headers",
  "WWW-Authenticate",
  "Object-Count",
  // Headers a diff answer never carried.
  "Cache-Control",
  "Pragma",
];

// Times may differ by a few seconds: the recorded server took its clock at several moments of a
// request.
const timeKeys = new Set(["changed", "stamp"]);

const show = (value: unknown): string =>
  typeof value === "string" ? value : Json.isNum(value) ? value.source : Json.stringify(value);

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

const compareValue = (path: string, got: unknown, want: unknown, problems: Array<string>): void => {
  if (Json.isMembers(want)) {
    if (!Json.isMembers(got)) {
      problems.push(`${path}: got ${show(got)}, want an object`);
      return;
    }
    const gotKeys = Object.keys(got).join(" ");
    const wantKeys = Object.keys(want).join(" ");
    if (gotKeys !== wantKeys) {
      problems.push(`${path}: keys ${gotKeys}, want ${wantKeys}`);
    }
    for (const [key, value] of Object.entries(want)) {
      if (!(key in got)) {
        continue;
      }
      if (timeKeys.has(key)) {
        const [gotTime, wantTime] = [Number(show(got[key])), Number(show(value))];
        if (!(Math.abs(gotTime - wantTime) <= 7)) {
          problems.push(`${path}.${key}: ${gotTime}, want ${wantTime}`);
        }
        continue;
      }
      compareValue(`${path}.${key}`, got[key], value, problems);
    }
    return;
  }
  if (Array.isArray(want)) {
    if (!Array.isArray(got) || got.length !== want.length) {
      const brief = Array.isArray(got) ? got.map(rowKey).join(",") : show(got);
      problems.push(`${path}: want ${want.length} items, got ${brief}`);
      return;
    }
    // Rows are matched by identity, not position: their order is not part of the protocol.
    const rows = new Map(got.map((row, index) => [rowKey(row, index), row]));
    want.forEach((row, index) => {
      const key = rowKey(row, index);
      if (rows.has(key)) {
        compareValue(`${path}[${key}]`, rows.get(key), row, problems);
      } else {
        problems.push(`${path}: missing ${key}`);
      }
    });
    return;
  }
  if (show(got) !== show(want)) {
    problems.push(`${path}: ${show(got)}, want ${show(want)}`);
  }
};

// Known, explained differences: probe file -> reason.
const exceptions = new Map(
  Object.entries({
    // ZenMoney stamps account cascade tombstones 10-13 s after its own serverTimestamp; ours carry
    // the request time. Nothing in the protocol depends on the difference.
    "231-cleanup.json": "deletion.stamp of accounts",
    "313-sem-cleanup-batch2.json": "deletion.stamp of accounts",
    "314-sem-b3-setup.json": "deletion.stamp of accounts",
    "326-sem-b3-cleanup.json": "deletion.stamp of accounts",
    "329-val-user-req-0.json": "deletion.stamp of accounts",
  }),
);

/** The problems of an answer against its probe; none when it matches. */
const compare = (
  probe: Probe,
  got: { readonly status: number; readonly headers: Headers.Headers; readonly text: string },
): ReadonlyArray<string> => {
  if (got.status !== probe.status) {
    return [`${probe.file}: status ${got.status}, want ${probe.status}; body ${got.text}`];
  }
  const problems: Array<string> = [];
  for (const name of comparedHeaders) {
    const [gotHeader, wantHeader] = [
      got.headers[name.toLowerCase()] ?? "",
      probe.headers[name] ?? "",
    ];
    if (gotHeader !== wantHeader) {
      problems.push(`${probe.file}: header ${name} = "${gotHeader}", want "${wantHeader}"`);
    }
  }
  // A text body (the 401, the 404 page, the empty preflight) is compared byte for byte.
  if (typeof probe.answer === "string") {
    if (got.text !== probe.answer) {
      problems.push(`${probe.file}: body ${got.text}`);
    }
    return problems;
  }
  // An error body is deterministic, so its ETag must match: that is byte equality.
  if (probe.status !== 200 && got.headers["etag"] !== probe.headers["ETag"]) {
    problems.push(`${probe.file}: ETag ${got.headers["etag"]}, want ${probe.headers["ETag"]}`);
  }
  const differences: Array<string> = [];
  try {
    compareValue("", Json.parse(got.text), probe.answer, differences);
  } catch {
    return [...problems, `${probe.file}: the body is not JSON: ${got.text}`];
  }
  return differences.length > 0 && exceptions.get(probe.file) === undefined
    ? [...problems, `${probe.file}:\n  ${differences.join("\n  ")}`]
    : problems;
};

it.layer(layerServer)("the recordings of ZenMoney", (it) => {
  it.effect(
    "are answered as ZenMoney answered them",
    () =>
      Effect.gen(function* () {
        // The /v8/suggest/ recordings are replayed by suggest/replay.test.ts, those of OAuth and
        // the discovery documents by oauth/replay.test.ts, the /mcp ones by mcp/http.test.ts, and
        // those of /parse_qr_code/ by receipts/Receipts.test.ts.
        const probes = yield* loadProbes(
          (file) =>
            !["-suggest-", "-oauth-", "-wk-", "-mcp-", "-qr-"].some((part) => file.includes(part)),
        );
        yield* seed(probes);
        const problems: Array<string> = [];
        let replayed = 0;
        for (const probe of probes) {
          // 502 and 503 were ZenMoney's outages, not answers.
          if (probe.status >= 502) {
            continue;
          }
          replayed += 1;
          yield* TestClock.setTime(clockFor(probe) * 1000);
          problems.push(...compare(probe, yield* sendProbe(probe)));
        }
        assert.deepStrictEqual(problems, []);
        // Every /v8/diff/ recording but the outages.
        assert.strictEqual(replayed, 296);
      }),
    { timeout: 60_000 },
  );
});
