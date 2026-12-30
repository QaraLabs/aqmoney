import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestClock from "effect/testing/TestClock";

import * as Dictionary from "../dictionary/Dictionary.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
import * as Documents from "../sync/Documents.ts";
import { layerConfig } from "../testing.ts";
import * as Rates from "./Rates.ts";
import { parseBankOfRussia, parseCurrencyApi } from "./sources.ts";

// Made-up rates in the two sources' formats.
const bankOfRussia = (usd: string) => `<?xml version="1.0" encoding="windows-1251"?>
<ValCurs Date="07.12.2026" name="Foreign Currency Market">
  <Valute ID="R01235"><NumCode>840</NumCode><CharCode>USD</CharCode><Nominal>1</Nominal><Name>US Dollar</Name><Value>${usd}</Value></Valute>
  <Valute ID="R01335"><NumCode>398</NumCode><CharCode>KZT</CharCode><Nominal>100</Nominal><Name>Kazakhstan Tenge</Name><Value>15,5000</Value></Valute>
  <Valute ID="R01589"><NumCode>960</NumCode><CharCode>XDR</CharCode><Nominal>1</Nominal><Name>SDR</Name><Value>110,0000</Value></Valute>
  <Valute ID="R00000"><NumCode>0</NumCode><CharCode>BAD</CharCode><Nominal>0</Nominal><Name>Nothing</Name><Value>1,0000</Value></Valute>
</ValCurs>`;

const currencyApi = `{"date":"2026-12-07","rub":{"usd":0.0125,"kzt":6.4,"isk":1.6,"btc":1.2e-7,"zero":0}}`;

it("reads the Bank of Russia's feed as RUB per unit", () => {
  assert.deepStrictEqual(
    [...(parseBankOfRussia(bankOfRussia("80,2500")) ?? [])],
    [
      ["USD", "80.25"],
      ["KZT", "0.155"],
      ["XDR", "110"],
    ],
  );
  assert.isUndefined(parseBankOfRussia("<html>Access denied</html>"));
});

it("reads the currency API as the inverse of units per ruble", () => {
  assert.deepStrictEqual(
    [...(parseCurrencyApi(currencyApi) ?? [])],
    [
      ["USD", "80"],
      ["KZT", "0.15625"],
      ["ISK", "0.625"],
      ["BTC", "8333333.333333333333"],
    ],
  );
  assert.isUndefined(parseCurrencyApi(`{"rub":{}}`));
  assert.isUndefined(parseCurrencyApi("not json"));
});

/** What the two sources answer; undefined is a failing source. */
interface Sources {
  bankOfRussia: string | undefined;
  currencyApi: string | undefined;
}

/** The services over a throwaway database, with the sources' answers in place of the network. */
const layerRates = (sources: Sources) =>
  Rates.layer.pipe(
    Layer.provideMerge(Dictionary.layer),
    Layer.provideMerge(Documents.layer),
    Layer.provide(NodeDatabase.layer),
    Layer.provide(layerConfig("http://localhost")),
    Layer.provide(NodeServices.layer),
    Layer.provide(
      Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request, url) => {
          const body = url.hostname === "www.cbr.ru" ? sources.bankOfRussia : sources.currencyApi;
          return Effect.succeed(
            HttpClientResponse.fromWeb(
              request,
              body === undefined ? new Response("down", { status: 502 }) : new Response(body),
            ),
          );
        }),
      ),
    ),
  );

const Stored = Schema.Struct({
  id: Schema.Number,
  shortTitle: Schema.String,
  rate: Schema.Number,
  changed: Schema.Number,
});

const decodeStored = Schema.decodeEffect(Schema.fromJsonString(Stored));

/** The stored instruments of these currency codes, in the order asked. */
const instruments = Effect.fnUntraced(function* (codes: ReadonlyArray<string>) {
  const documents = yield* Documents.Documents;
  const stored = yield* documents.byField(Documents.shared, "instrument", "shortTitle", codes);
  const decoded = yield* Effect.forEach(stored, (text) => decodeStored(text));
  return codes.flatMap((code) => decoded.filter((instrument) => instrument.shortTitle === code));
});

const day = Date.UTC(2026, 11, 7, 9) / 1000;

it.effect("creates an instrument per currency with a rate and moves only the changed ones", () => {
  const sources: Sources = { bankOfRussia: bankOfRussia("80,2500"), currencyApi };
  return Effect.gen(function* () {
    const rates = yield* Rates.Rates;
    const dictionary = yield* Dictionary.Dictionary;
    yield* TestClock.setTime(day * 1000);
    yield* dictionary.seedIfEmpty;
    assert.isUndefined(yield* dictionary.instrumentId("KZT"));

    // USD, KZT and ISK: XDR and BTC are not ISO 4217 currencies, and RUB is the unit.
    assert.strictEqual(yield* rates.refresh, 3);
    // The Bank of Russia's rate where it has one, the currency API's for the rest; a code that
    // is not an ISO currency gets no instrument.
    assert.deepStrictEqual(yield* instruments(["RUB", "USD", "KZT", "ISK", "BTC"]), [
      { id: 643, shortTitle: "RUB", rate: 1, changed: day },
      { id: 840, shortTitle: "USD", rate: 80.25, changed: day },
      { id: 398, shortTitle: "KZT", rate: 0.155, changed: day },
      { id: 352, shortTitle: "ISK", rate: 0.625, changed: day },
    ]);
    assert.strictEqual(yield* dictionary.instrumentId("KZT"), 398);

    // Later the same day the dollar has moved: a client's diff carries the dollar alone.
    sources.bankOfRussia = bankOfRussia("81,0000");
    yield* TestClock.adjust("1 hour");
    yield* rates.refresh;
    assert.deepStrictEqual(yield* instruments(["USD", "KZT"]), [
      { id: 840, shortTitle: "USD", rate: 81, changed: day + 3600 },
      { id: 398, shortTitle: "KZT", rate: 0.155, changed: day },
    ]);
  }).pipe(Effect.provide(layerRates(sources)));
});

it.effect("takes every rate from the currency API when the Bank of Russia does not answer", () =>
  Effect.gen(function* () {
    const rates = yield* Rates.Rates;
    yield* rates.refresh;
    assert.deepStrictEqual(
      (yield* instruments(["USD", "KZT"])).map(({ rate, shortTitle }) => [shortTitle, rate]),
      [
        ["USD", 80],
        ["KZT", 0.15625],
      ],
    );
  }).pipe(Effect.provide(layerRates({ bankOfRussia: undefined, currencyApi }))),
);

it.effect("keeps what is stored when no source answers", () => {
  const sources: Sources = { bankOfRussia: bankOfRussia("80,2500"), currencyApi };
  return Effect.gen(function* () {
    const rates = yield* Rates.Rates;
    yield* rates.refresh;
    const before = yield* instruments(["USD", "KZT", "ISK"]);

    sources.bankOfRussia = "<html>Access denied</html>";
    sources.currencyApi = undefined;
    yield* TestClock.adjust("1 day");
    const failure = yield* Effect.flip(rates.refresh);
    assert.deepStrictEqual(
      failure,
      new Rates.RatesUnavailable({ source: "bank-of-russia", reason: "body", stored: 0 }),
    );
    assert.deepStrictEqual(yield* instruments(["USD", "KZT", "ISK"]), before);
  }).pipe(Effect.provide(layerRates(sources)));
});

it.effect("stores the Bank of Russia's rates and reports the currency API's failure", () =>
  Effect.gen(function* () {
    const rates = yield* Rates.Rates;
    const failure = yield* Effect.flip(rates.refresh);
    assert.deepStrictEqual(
      failure,
      new Rates.RatesUnavailable({ source: "currency-api", reason: "request", stored: 2 }),
    );
    assert.deepStrictEqual(
      (yield* instruments(["USD", "ISK"])).map(({ shortTitle }) => shortTitle),
      ["USD"],
    );
  }).pipe(
    Effect.provide(layerRates({ bankOfRussia: bankOfRussia("80,2500"), currencyApi: undefined })),
  ),
);
