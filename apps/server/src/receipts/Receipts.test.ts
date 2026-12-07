// `/parse_qr_code/` over the made-up receipt fetchers in testdata/zenplugins, which run in the
// plugin host as real ones do and reach no network.
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as PluginHost from "../banks/PluginHost.ts";
import * as ServerConfig from "../config.ts";
import * as Dictionary from "../dictionary/Dictionary.ts";
import * as Json from "../json/Json.ts";
import * as Database from "../persistence/Database.ts";
import { layerApi, layerHttp, layerZenMoney } from "../server.ts";
import * as Suggest from "../suggest/Suggest.ts";
import * as Documents from "../sync/Documents.ts";
import {
  layerConfig,
  layerProbeAuth,
  loadProbes,
  probeToken,
  seedProbeUser,
  sendProbe,
} from "../testing.ts";
import { isReceiptCode } from "./qr.ts";
import * as Receipts from "./Receipts.ts";

const seed = Effect.gen(function* () {
  const documents = yield* Documents.Documents;
  yield* seedProbeUser;
  yield* documents.put(
    Documents.shared,
    "instrument",
    "398",
    1,
    '{"id":398,"title":"Tenge","shortTitle":"KZT","symbol":"₸","rate":1,"changed":1}',
  );
});

/** The server with the recorded token as its only session. */
const layerServer = Layer.effectDiscard(seed).pipe(
  Layer.provideMerge(layerHttp),
  Layer.provide(layerZenMoney),
  Layer.provideMerge(layerApi),
  Layer.provide(Layer.mergeAll(layerProbeAuth, Suggest.layerTagSuggester)),
  Layer.provideMerge(Database.layer),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig("https://api.zenmoney.ru")),
  Layer.provideMerge(NodeServices.layer),
);

const post = (code: unknown, headers: Record<string, string> = {}) =>
  HttpClientRequest.post("/parse_qr_code/").pipe(
    HttpClientRequest.bearerToken(probeToken),
    HttpClientRequest.setHeaders(headers),
    HttpClientRequest.bodyJsonUnsafe({ code }),
    HttpClient.execute,
    Effect.flatMap((response) =>
      Effect.map(response.text, (text) => ({
        status: response.status,
        text,
        cors: response.headers["access-control-allow-origin"],
      })),
    ),
  );

const notFound = '{"error":{"message":"Receipt not found","code":"notFound"}}';
const failed = '{"error":"invalid_request"}';

// Real processes and real time: no test clock.
it.layer(layerServer, { excludeTestServices: true })("receipts", (it) => {
  it.effect("answers a body without a code and a code of no receipt as ZenMoney did", () =>
    Effect.gen(function* () {
      const probes = yield* loadProbes((file) => file.includes("-qr-"));
      assert.lengthOf(probes, 2);
      for (const probe of probes) {
        const answer = yield* sendProbe(probe);
        assert.strictEqual(answer.status, probe.status, probe.file);
        assert.strictEqual(answer.text, Json.stringify(probe.answer), probe.file);
        assert.strictEqual(answer.headers["content-type"], probe.headers["Content-Type"]);
        assert.strictEqual(answer.headers["etag"], probe.headers["ETag"], probe.file);
        // ZenMoney answers this route without CORS.
        assert.isUndefined(answer.headers["access-control-allow-origin"]);
      }
    }),
  );

  it.effect("needs a live token", () =>
    Effect.gen(function* () {
      for (const token of [undefined, "not-a-real-token"]) {
        const response = yield* HttpClientRequest.post("/parse_qr_code/").pipe(
          token === undefined ? (request) => request : HttpClientRequest.bearerToken(token),
          HttpClientRequest.bodyJsonUnsafe({ code: "https://alpha.example/?i=1" }),
          HttpClient.execute,
        );
        assert.strictEqual(response.status, 401);
        assert.strictEqual(yield* response.text, "Unauthorized");
      }
      const get = yield* HttpClient.get("/parse_qr_code/");
      assert.strictEqual(get.status, 404);
    }),
  );

  it.effect(
    "answers a receipt a fetcher found in ZenMoney's shape",
    () =>
      Effect.gen(function* () {
        const want =
          `{"sum":8565,"instrument":398,"date":"2026-11-27","time":"19:29:57.000","operation":"sale","payee":"Shop",` +
          `"address":"Street 1","inn":null,"cashSum":null,"cardSum":8565,"items":[{"name":"Wine","quantity":1,"sum":8550,` +
          `"price":8550},{"name":"Bag","quantity":0.5,"sum":15,"price":30}]}`;
        assert.deepStrictEqual(yield* post("https://alpha.example/?i=1"), {
          status: 200,
          text: want,
          cors: undefined,
        });
        // A till's http link is asked again as https when no fetcher takes it as it is.
        const plain = yield* post("http://alpha.example/?i=1");
        assert.deepStrictEqual([plain.status, plain.text], [200, want]);
      }),
    { timeout: 60_000 },
  );

  it.effect(
    "tells a receipt that is not there from a code nobody takes and from a failure",
    () =>
      Effect.gen(function* () {
        const cases: ReadonlyArray<readonly [string, number, string]> = [
          ["https://alpha.example/?i=missing", 404, notFound],
          // Not there yet.
          ["https://alpha.example/?i=later", 404, notFound],
          // Only the fetcher whose operator is down takes it.
          ["https://beta.example/?i=1", 500, failed],
          // No fetcher's matcher takes these.
          ["https://beta.example/?skip=1", 500, failed],
          ["t=20240315T1405&s=10&fn=1&i=2&fp=3", 500, failed],
        ];
        for (const [code, status, text] of cases) {
          const answer = yield* post(code);
          assert.deepStrictEqual([answer.status, answer.text], [status, text], code);
        }
      }),
    { timeout: 60_000 },
  );

  it.effect("answers a browser with CORS, and anything else without", () =>
    Effect.gen(function* () {
      const origin = { origin: "https://aqmoney.app" };
      const preflight = yield* HttpClientRequest.options("/parse_qr_code/").pipe(
        HttpClientRequest.setHeaders(origin),
        HttpClient.execute,
      );
      assert.strictEqual(preflight.status, 204);
      assert.strictEqual(preflight.headers["access-control-allow-origin"], "*");
      assert.strictEqual((yield* post("", origin)).cors, "*");
      assert.isUndefined((yield* post("")).cors);
    }),
  );
});

describe("receipts without a ZenPlugins checkout", () => {
  const layerNoCheckout = Receipts.layer.pipe(
    Layer.provide(PluginHost.layer),
    Layer.provide(Dictionary.layer),
    Layer.provide(Documents.layer),
    Layer.provide(Database.layer),
    Layer.provide(
      Layer.effect(
        ServerConfig.ServerConfig,
        Effect.gen(function* () {
          const config = yield* ServerConfig.ServerConfig;
          return { ...config, zenPlugins: `${config.dbPath}.nowhere` };
        }),
      ).pipe(Layer.provideMerge(layerConfig("http://localhost"))),
    ),
    Layer.provide(NodeServices.layer),
  );

  it.effect("finds no receipt for a code it recognises, and refuses the rest", () =>
    Effect.gen(function* () {
      const receipts = yield* Receipts.Receipts;
      for (const code of [
        "t=20240315T1405&s=10&fn=1&i=2&fp=3",
        "https://consumer.oofd.kz/?i=1&f=2",
      ]) {
        assert.strictEqual((yield* Effect.flip(receipts.byCode(code)))._tag, "ReceiptNotFound");
      }
      const garbage = yield* Effect.flip(receipts.byCode("aqprobe-not-a-receipt"));
      assert.strictEqual(garbage._tag, "NotAReceipt");
    }).pipe(Effect.provide(layerNoCheckout)),
  );

  it("recognises the QR codes of Russian and Kazakh receipts", () => {
    for (const code of [
      "t=20240315T1405&s=1234.50&fn=9999078900001234&i=12345&fp=1234567890&n=1",
      "t=20240315T140530&s=10,5&fn=1&i=2&fp=3",
      " https://consumer.oofd.kz/?i=123456789&f=010101010101&s=2500.00&t=20240315T140530 ",
      "http://ofd1.kz/t/?i=1&f=2",
    ]) {
      assert.isTrue(isReceiptCode(code), code);
    }
    for (const code of [
      "",
      "aqprobe-not-a-receipt",
      "t=bad&s=1&fn=1&i=1&fp=1",
      "t=20240230T1405&s=1&fn=1&i=1&fp=1",
      "t=20240315T1405&s=x&fn=1&i=1&fp=1",
      "t=20240315T1405&s=1&i=1&fp=1",
      "https://example.com/?i=1&f=2",
      "https://ofd1.kz/?i=1",
      "https://evilofd1.kz/?i=1&f=2",
    ]) {
      assert.isFalse(isReceiptCode(code), code);
    }
  });
});
