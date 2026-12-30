import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as Json from "../json/Json.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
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
  Layer.provideMerge(NodeDatabase.layer),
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

// Made up, in the layout of real tickets: 48 columns, thousands apart with a no-break space.
const ticket = (items: string, footer: string, total: string, kind = "Сату/Продажа") =>
  [
    '              ТОО "Берёзка"',
    "              БСН/БИН 000000000000",
    `                  ${kind}`,
    "УАҚЫТЫ/ВРЕМЯ: 27.11.2026 19:29:57",
    "***********************************************",
    ...items.split("\n"),
    "------------------------------------------------",
    ...footer.split("\n"),
    `БАРЛЫҒЫ/ИТОГО: ${total}`,
  ].map((line) => ({ text: line.replaceAll("~", "\u00A0").padEnd(48) }));
const basket = (items: string, footer: string, total: string, kind?: string) =>
  Receipts.parseTicket(ticket(items, footer, total, kind), 398);
const itemsOf = (receipt: ReturnType<typeof basket>) =>
  receipt.items.map((item) => [
    item.name,
    ...[item.quantity, item.price, item.sum].map((n) => n.source),
  ]);

describe("fiscal receipts", () => {
  it("uses only fixed operator endpoints and no other QR parameters", () => {
    assert.strictEqual(
      Receipts.operatorUrl("http://consumer.wofd.kz/?f=1&i=2&t=20261201T102030&extra=private")
        ?.href,
      "https://cabinet.wofd.kz/api/tickets?registrationNumber=1&ticketNumber=2&ticketDate=2026-12-01",
    );
    assert.isUndefined(Receipts.operatorUrl("https://evil.wofd.kz/?f=1&i=2&t=20261201T102030"));
  });
  it("tells a receipt or a till that is not there from an answer it cannot read", () => {
    for (const answer of [
      { found: 0 },
      { data: { found: "0" } },
      { code: 5, text: "Касса не найдена" },
      { error: { code: 5, text: "Касса не найдена" } },
    ]) {
      assert.isUndefined(Receipts.linesOf(answer));
    }
    const ticket = [{ text: "Shop" }];
    assert.deepStrictEqual(Receipts.linesOf({ data: { found: 1, ticket } }), ticket);
    assert.throws(() => Receipts.linesOf({ code: 13 }));
  });
  it("reads a KOFD ticket: thousands, free extras, a price without a unit", () => {
    const receipt = basket(
      `Обед большой
1 (Штука) x 0,00₸                        = 0,00₸
                                      НДС  0,00₸
Бургер
2 (Штука) x 1~700,50₸                = 3~401,00₸
                                    НДС  468,97₸
Хлеб (КОД:160692)
0,5 x 200,00₸                          = 100,00₸
NTIN: 0200000000000`,
      "    Банковская карта:                  3~501,00₸",
      "3~501,00₸",
      "Продажа",
    );
    assert.deepStrictEqual(itemsOf(receipt), [
      ["Обед большой", "1", "0", "0"],
      ["Бургер", "2", "1700.5", "3401"],
      ["Хлеб", "0.5", "200", "100"],
    ]);
    assert.strictEqual(
      Json.stringify({ ...receipt, items: [] }),
      '{"sum":3501,"instrument":398,"date":"2026-11-27","time":"19:29:57.000","operation":"sale",' +
        String.raw`"payee":"ТОО \"Берёзка\"","address":null,"inn":null,"cashSum":null,"cardSum":3501,"items":[]}`,
    );
  });

  it("reads a WOFD ticket: wrapped names, rounding, discounts, two ways to pay", () => {
    const receipt = basket(
      `1. 2000000000000: Филе ЦБ Курица Рябая на подл
ожке кг
0,796 (Килограмм/Килограмм) x 2~540,00₸= 2~021,84₸
                                ҚҚС/НДС  278,87₸
ЖЕҢІЛДІК/СКИДКА
Коррекция округления                       0,84₸
Витамины
1 (Дана/Штука) x 415,00₸               = 415,00₸
010000000000000021KCaEyWM9EUCVP
GTIN: 00000000000000
ЖЕҢІЛДІК/СКИДКА
Скидка                                    37,00₸
                                  ҚҚС/НДС  5,10₸
ҮСТЕМЕ БАҒА/НАЦЕНКА
Наценка                                    1,00₸`,
      `    Наличные:                          1~000,00₸
    Банк картасы/Банковская карта:       400,00₸
    Мобильді/Мобильный:                1~000,00₸`,
      "2~400,00₸",
    );
    assert.deepStrictEqual(itemsOf(receipt), [
      ["Филе ЦБ Курица Рябая на подложке кг", "0.796", "2540", "2021"],
      ["Витамины", "1", "415", "415"],
    ]);
    assert.strictEqual(receipt.cashSum?.source, "1000");
    assert.strictEqual(receipt.cardSum?.source, "1400");
  });

  it("refuses a ticket with a line it cannot read or a total that does not match", () => {
    const item = "Хлеб\n1 x 200,00₸ = 200,00₸";
    assert.strictEqual(basket(item, "", "200,00₸", "Возврат продажи").operation, "refund");
    assert.throws(() => basket(`${item}\nЧто-то новое 5,00₸`, "", "200,00₸"));
    assert.throws(() => basket(item, "", "1~200,00₸"));
  });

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
