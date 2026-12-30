import { and, asc, desc, eq, gt, lte, sql } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as Database from "../persistence/Database.ts";
import { rates } from "../persistence/schema/rates.ts";
import * as Documents from "../sync/Documents.ts";
import { Country, Instrument } from "../sync/entities.ts";
import * as Json from "../json/Json.ts";
import { countries, currencies, domain, numericCode } from "./iso.ts";

/**
 * The shared dictionaries every user's diff carries: instruments (currencies) and countries.
 * Companies stay empty. The rows are ours, from ISO data, under ISO numeric ids; ZenMoney's own
 * dictionary and ids are not copied.
 */
export class Dictionary extends Context.Service<
  Dictionary,
  {
    /**
     * Writes the instruments and countries into a database that has no dictionary row yet, so an
     * imported dictionary is never mixed with ours. True when it seeded.
     */
    readonly seedIfEmpty: Effect.Effect<boolean, Database.DatabaseError>;
    /** The id of the stored instrument of a currency code; undefined while there is none. */
    readonly instrumentId: (
      code: string,
    ) => Effect.Effect<number | undefined, Database.DatabaseError>;
    /** The ids of the stored instruments by currency code. */
    readonly instrumentIds: Effect.Effect<ReadonlyMap<string, number>, Database.DatabaseError>;
    /**
     * The price of one unit of an instrument in RUB on a date (YYYY-MM-DD): the last stored rate
     * on or before it, or, where the history starts later, the first one after. Undefined without
     * a stored rate.
     */
    readonly rateOn: (
      instrument: number,
      date: string,
    ) => Effect.Effect<number | undefined, Database.DatabaseError>;
    /**
     * Stores the rates of one day (YYYY-MM-DD; RUB per unit as decimal text, by currency code)
     * and brings the instruments in line with the rate history. Codes that are not ISO 4217
     * currencies are left out. Answers how many currencies' rates were stored.
     */
    readonly storeRates: (
      date: string,
      rates: ReadonlyMap<string, string>,
    ) => Effect.Effect<number, Database.DatabaseError>;
  }
>()("aqmoney/server/dictionary/Dictionary") {}

const decodeInstrument = Schema.decodeUnknownEffect(Instrument);
const encodeInstrument = Schema.encodeEffect(Instrument);
const encodeCountry = Schema.encodeEffect(Country);

/** The decimal forms a rate source stores; NaN for anything else. */
const parseRate = (text: string): number =>
  /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text) ? Number(text) : Number.NaN;

const make = Effect.gen(function* () {
  const db = yield* Database.Database;
  const documents = yield* Documents.Documents;

  /** The last stored rate of every instrument that has one. */
  const latestRates = db
    .select()
    .from(rates)
    .orderBy(rates.date)
    .pipe(
      Effect.map((rows) => new Map(rows.map((row) => [row.instrument, parseRate(row.rate)]))),
      Database.failed("read exchange rates"),
    );

  /** The stored instruments by currency code. */
  const storedInstruments = Effect.gen(function* () {
    const stored = yield* documents.byField(
      Documents.shared,
      "instrument",
      "shortTitle",
      currencies.map((currency) => currency.code),
    );
    const instruments = yield* Effect.forEach(stored, (text) =>
      Effect.suspend(() => decodeInstrument(Json.parse(text))).pipe(Effect.orDie),
    );
    return new Map(instruments.map((instrument) => [instrument.shortTitle, instrument]));
  });

  /**
   * Brings the instruments in line with the rate history. `rate` is the price of one unit in
   * RUB. RUB is always present; another instrument is written only once a positive rate is
   * stored, because clients reject an instrument without one and their whole sync would fail. A
   * stored instrument keeps its id, title and symbol; `changed` moves only with the rate, so a
   * diff carries only the instruments whose rate moved.
   */
  const refreshInstruments = Effect.fnUntraced(function* (now: number) {
    const stored = yield* storedInstruments;
    const known = yield* latestRates;
    for (const currency of currencies) {
      const existing = stored.get(currency.code);
      const id = existing?.id ?? currency.num;
      const rate = currency.code === "RUB" ? 1 : known.get(id);
      if (rate === undefined || !(rate > 0) || existing?.rate === rate) {
        continue;
      }
      const instrument = yield* encodeInstrument({
        id,
        title: existing?.title ?? currency.name,
        shortTitle: currency.code,
        symbol: existing?.symbol ?? currency.symbol,
        rate,
        changed: now,
      }).pipe(Effect.orDie);
      yield* documents.put(
        Documents.shared,
        "instrument",
        String(id),
        now,
        Json.stringify(instrument),
      );
    }
  });

  // Read inside the transaction, like a diff's clock: no cursor can pass this time before the
  // rows are visible.
  const seconds = Effect.map(Clock.currentTimeMillis, (millis) => Math.floor(millis / 1000));

  const seed = Effect.gen(function* () {
    const now = yield* seconds;
    yield* refreshInstruments(now);
    for (const country of countries) {
      const encoded = yield* encodeCountry({
        id: country.num,
        title: country.name,
        // The currency's id whether or not the instrument is stored yet; 0 for no currency.
        currency: numericCode(country.currency) ?? 0,
        domain: domain(country),
      }).pipe(Effect.orDie);
      yield* documents.put(
        Documents.shared,
        "country",
        String(country.num),
        now,
        Json.stringify(encoded),
      );
    }
  });

  return Dictionary.of({
    seedIfEmpty: documents.transaction(
      Effect.gen(function* () {
        const rows = yield* documents.count(Documents.shared, ["instrument", "country", "company"]);
        if (rows > 0) {
          return false;
        }
        yield* seed;
        return true;
      }),
    ),
    instrumentId: Effect.fn("Dictionary.instrumentId")(function* (code: string) {
      return (yield* storedInstruments).get(code)?.id;
    }),
    instrumentIds: Effect.map(
      storedInstruments,
      (stored) => new Map([...stored].map(([code, instrument]) => [code, instrument.id])),
    ),
    rateOn: Effect.fn("Dictionary.rateOn")(function* (instrument: number, date: string) {
      const nearest = (after: boolean) =>
        db
          .select({ rate: rates.rate })
          .from(rates)
          .where(
            and(
              eq(rates.instrument, instrument),
              after ? gt(rates.date, date) : lte(rates.date, date),
            ),
          )
          .orderBy(after ? asc(rates.date) : desc(rates.date))
          .limit(1)
          .pipe(
            Effect.map((rows) => rows[0]?.rate),
            Database.failed("read an exchange rate"),
          );
      const rate = (yield* nearest(false)) ?? (yield* nearest(true));
      return rate === undefined ? undefined : parseRate(rate);
    }),
    storeRates: Effect.fn("Dictionary.storeRates")(function* (date, published) {
      return yield* documents.transaction(
        Effect.gen(function* () {
          const stored = yield* storedInstruments;
          const rows = currencies.flatMap((currency) => {
            const rate = published.get(currency.code);
            return rate === undefined || currency.code === "RUB"
              ? []
              : [{ instrument: stored.get(currency.code)?.id ?? currency.num, date, rate }];
          });
          // Durable Objects allow 100 bound parameters per statement.
          for (let offset = 0; offset < rows.length; offset += 33) {
            yield* db
              .insert(rates)
              .values(rows.slice(offset, offset + 33))
              .onConflictDoUpdate({
                target: [rates.instrument, rates.date],
                set: { rate: sql`excluded.rate` },
              })
              .pipe(Database.failed("store exchange rates"));
          }
          yield* refreshInstruments(yield* seconds);
          return rows.length;
        }),
      );
    }),
  });
});

export const layer = Layer.effect(Dictionary, make);

/** Seeds an empty dictionary when the server starts. */
export const layerSeed = Layer.effectDiscard(
  Effect.gen(function* () {
    const dictionary = yield* Dictionary;
    if (yield* dictionary.seedIfEmpty) {
      yield* Effect.logInfo("Dictionary seeded");
    }
  }),
);
