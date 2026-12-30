// Replays the recorded `/v8/suggest/` requests (testdata/probes). ZenMoney's venue base and its
// choice among the recorded user's tags are not reproduced (docs/protocol/unknowns.md), so those
// parts are compared by shape and everything else byte for byte.
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import type * as Headers from "effect/http/Headers";

import * as Json from "../json/Json.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
import { layerApi, layerHttp, layerZenMoney } from "../server.ts";
import * as Documents from "../sync/Documents.ts";
import * as Entities from "../sync/entities.ts";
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
import * as Suggest from "./Suggest.ts";

/** The recorded login with the recorded account's categories and no transactions. */
const seed = Effect.gen(function* () {
  const documents = yield* Documents.Documents;
  yield* seedProbeUser;
  for (const [id, title] of Object.entries(probeTags)) {
    const tag = yield* Schema.encodeEffect(Entities.Tag)({
      ...Entities.newTag,
      id,
      user: probeUser,
      title,
      showOutcome: true,
      budgetOutcome: true,
    });
    yield* documents.put(probeUser, "tag", id, 1, Json.stringify(tag));
  }
});

/** The server with the recorded token as its only session. `publicUrl` is ZenMoney's, for the 401 realm. */
const layerServer = Layer.effectDiscard(seed).pipe(
  Layer.provideMerge(layerHttp),
  // The routes of the import need it; no recording calls them, so its HttpClient is never used.
  Layer.provide(layerZenMoney),
  Layer.provideMerge(layerApi),
  Layer.provide(Layer.mergeAll(layerProbeAuth, Suggest.layerTagSuggester)),
  Layer.provideMerge(NodeDatabase.layer),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig("https://api.zenmoney.ru")),
  Layer.provideMerge(NodeServices.layer),
);

// Recorded tags the model deliberately does not reproduce: probe file -> reason.
const exceptions = new Map(
  Object.entries({
    "005-suggest-unknown.json": "ZenMoney put a nonsense payee in cafes; nothing in it says cafe",
    "015-suggest-repeat.json": "the same as 005",
  }),
);

/** The elements of an answer: an object is one. */
const itemsOf = (value: unknown): ReadonlyArray<unknown> =>
  Array.isArray(value) ? value : [value];

/** The problems of an answer against its probe; none when it matches. */
const compare = (
  probe: Probe,
  got: { readonly status: number; readonly headers: Headers.Headers; readonly text: string },
): ReadonlyArray<string> => {
  if (got.status !== probe.status) {
    return [`${probe.file}: status ${got.status}, want ${probe.status}; body ${got.text}`];
  }
  const problems: Array<string> = [];
  for (const name of [
    "Content-Type",
    "Access-Control-Allow-Origin",
    "Access-Control-Allow-Methods",
    "Access-Control-Allow-Headers",
    "WWW-Authenticate",
  ]) {
    const [gotHeader, wantHeader] = [
      got.headers[name.toLowerCase()] ?? "",
      probe.headers[name] ?? "",
    ];
    if (gotHeader !== wantHeader) {
      problems.push(`${probe.file}: header ${name} = "${gotHeader}", want "${wantHeader}"`);
    }
  }
  // A text body (the 401).
  if (typeof probe.answer === "string") {
    if (got.text !== probe.answer) {
      problems.push(`${probe.file}: body ${got.text}`);
    }
    return problems;
  }
  const want = itemsOf(probe.answer);
  const modelled = want.some(
    (item) =>
      Json.isMembers(item) &&
      (typeof item["merchantVenue"] === "string" || Array.isArray(item["tag"])),
  );
  if (!modelled) {
    // Nothing in it depends on ZenMoney's venue base or the user's tags: byte equality, so the
    // ETag too.
    const text = Json.stringify(probe.answer);
    if (got.text !== text || got.headers["etag"] !== probe.headers["ETag"]) {
      problems.push(`${probe.file}: ${got.text} (ETag ${got.headers["etag"]}), want ${text}`);
    }
    return problems;
  }
  const answered = itemsOf(Json.parse(got.text));
  if (answered.length !== want.length) {
    return [...problems, `${probe.file}: ${answered.length} items, want ${want.length}`];
  }
  want.forEach((wanted, index) => {
    const item = answered[index];
    if (!Json.isMembers(wanted)) {
      if (Json.stringify(item) !== Json.stringify(wanted)) {
        problems.push(
          `${probe.file}[${index}]: ${Json.stringify(item)}, want ${Json.stringify(wanted)}`,
        );
      }
      return;
    }
    if (!Json.isMembers(item)) {
      problems.push(`${probe.file}[${index}]: not an object`);
      return;
    }
    const [gotKeys, wantKeys] = [Object.keys(item).join(" "), Object.keys(wanted).join(" ")];
    if (gotKeys !== wantKeys) {
      problems.push(`${probe.file}[${index}]: keys ${gotKeys}, want ${wantKeys}`);
    }
    for (const [key, value] of Object.entries(wanted)) {
      const answer = Json.stringify(item[key]);
      if (key === "merchantVenue") {
        // There is no venue base here.
        if (item[key] !== null) {
          problems.push(`${probe.file}[${index}]: merchantVenue ${answer}`);
        }
      } else if (key === "tag" && value !== null) {
        const tags: ReadonlyArray<unknown> = Array.isArray(item[key]) ? item[key] : [];
        const own = tags.length === 1 && Object.keys(probeTags).some((id) => id === tags[0]);
        if (!own && exceptions.get(probe.file) === undefined) {
          problems.push(`${probe.file}[${index}]: tag ${answer}, want one of the user's tags`);
        }
      } else if (answer !== Json.stringify(value)) {
        problems.push(`${probe.file}[${index}]: ${key} = ${answer}, want ${Json.stringify(value)}`);
      }
    }
  });
  return problems;
};

/** A POST of a raw body with the recorded token. */
const post = (body: string) =>
  sendProbe({
    file: "",
    method: "POST",
    path: "/v8/suggest/",
    auth: "test",
    contentType: "application/json",
    body,
    status: 200,
    headers: {},
    answer: null,
  });

const cafes = "f1ec504e-4a51-4095-a945-a2c690b525fc";

it.layer(layerServer)("the recordings of ZenMoney's suggest", (it) => {
  it.effect("are answered as ZenMoney answered them", () =>
    Effect.gen(function* () {
      const probes = yield* loadProbes((file) => file.includes("-suggest-"));
      const problems: Array<string> = [];
      for (const probe of probes) {
        problems.push(...compare(probe, yield* sendProbe(probe)));
      }
      assert.deepStrictEqual(problems, []);
      assert.strictEqual(probes.length, 29);
    }),
  );

  // Our choices where nothing is recorded (docs/protocol/unknowns.md).
  it.effect("answers the shapes no recording shows", () =>
    Effect.gen(function* () {
      const cases: ReadonlyArray<readonly [string, string]> = [
        // Non-object elements, `{}` and `{"payee": ""}` are echoed (probes 007, 286).
        [
          `[1, "x", null, {}, {"payee": ""}, {"payee": "KFC"}]`,
          `[1,"x",null,{},{"payee":""},{"payee":"KFC","comment":null,"merchant":null,"merchantVenue":null,"tag":["${cafes}"]}]`,
        ],
        // Sent tag and merchant are kept (probe 337); a string mcc is read (probe 286); an empty
        // payee with an originalPayee uses originalPayee; a number keeps its source digits.
        [
          `{"tag": ["other"], "merchant": "m", "payee": "", "originalPayee": "ZZQX ALMATY", "mcc": "5812", "outcome": 1.50}`,
          `{"tag":["other"],"merchant":"m","payee":"ZZQX ALMATY","originalPayee":"ZZQX ALMATY","mcc":"5812","outcome":1.50,"comment":null,"merchantVenue":null}`,
        ],
        // A comment is not read.
        [
          `{"comment": "такси до дома", "foo": {"a": 1}}`,
          `{"comment":"такси до дома","foo":{"a":1},"payee":null,"merchant":null,"merchantVenue":null,"tag":null}`,
        ],
      ];
      for (const [body, want] of cases) {
        const got = yield* post(body);
        assert.deepStrictEqual([got.status, got.text], [200, want], body);
      }
      const scalar = yield* post(`"x"`);
      assert.deepStrictEqual([scalar.status, scalar.text], [400, '{"error":"invalid_request"}']);
      const long = yield* post(Json.stringify(Array.from({ length: 1001 }, () => ({}))));
      assert.deepStrictEqual([long.status, long.text], [400, '{"error":"invalid_request"}']);
    }),
  );
});
