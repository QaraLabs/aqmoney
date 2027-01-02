import { createHash } from "node:crypto";

import { asc, eq, sql } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as Database from "../persistence/Database.ts";
import { dictionary, rates } from "../persistence/schema/dictionary.ts";
import { countries, currencies, domain, numericCode } from "./iso.ts";

const { failed } = Database;

/** ZenMoney's shape, which the app reads. */
const Instrument = Schema.Struct({
  id: Schema.Number,
  title: Schema.String,
  shortTitle: Schema.String,
  symbol: Schema.String,
  /** The price of one unit in RUB. */
  rate: Schema.Number,
  /** When the rate last moved, in Unix seconds. */
  changed: Schema.Number,
});
type Instrument = typeof Instrument.Type;
interface Country {
  readonly id: number;
  readonly title: string;
  readonly currency: number;
  readonly domain: string | null;
}
// The server wrote these itself.
const decodeInstrument = Schema.decodeUnknownSync(Schema.fromJsonString(Instrument));

/**
 * The currencies and countries every account is read with. The rows are ours, from ISO data, under ISO numeric ids. A
 * bank (`company`) is there only where somebody put one in: an account may name it.
 */
export class Dictionary extends Context.Service<
  Dictionary,
  {
    /** Writes the currencies and countries into a database that has none. True when it did. */
    readonly seedIfEmpty: Effect.Effect<boolean, Database.DatabaseError>;
    /** The id of a currency by its code; undefined while it has no rate. */
    readonly instrumentId: (
      code: string,
    ) => Effect.Effect<number | undefined, Database.DatabaseError>;
    /** Every stored rate of a currency by date (YYYY-MM-DD), oldest first: one unit in RUB. */
    readonly history: (
      instrument: number,
    ) => Effect.Effect<
      ReadonlyArray<readonly [date: string, rate: number]>,
      Database.DatabaseError
    >;
    /** All of it as JSON text, by kind, and its ETag. */
    readonly document: Effect.Effect<
      { readonly text: string; readonly etag: string },
      Database.DatabaseError
    >;
    /**
     * Stores the rates of one day (YYYY-MM-DD; RUB per unit as decimal text, by currency code) and brings the currencies
     * in line with them. Codes that are not ISO 4217 currencies are left out. Answers how many were stored.
     */
    readonly storeRates: (
      date: string,
      rates: ReadonlyMap<string, string>,
    ) => Effect.Effect<number, Database.DatabaseError>;
  }
>()("aqmoney/server/dictionary/Dictionary") {}

/** The decimal forms a rate source stores; NaN for anything else. */
const parseRate = (text: string): number =>
  /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text) ? Number(text) : Number.NaN;

const currencyCodes = new Set(currencies.map((currency) => currency.code));
const kinds = ["instrument", "country", "company"] as const;

const make = Effect.gen(function* () {
  const db = yield* Database.Database;
  const dataVersion = yield* Database.DataVersion;
  /** What `document` answers, until a rate moves here or in another process. */
  let published:
    | { readonly version: number; readonly text: string; readonly etag: string }
    | undefined;
  /** What `history` answers, by currency, for as long. */
  let histories = { version: 0, of: new Map<number, ReadonlyArray<readonly [string, number]>>() };

  /** All of it happens, or none. */
  const transaction = <A>(
    operation: string,
    work: Effect.Effect<A, Database.DatabaseError>,
  ): Effect.Effect<A, Database.DatabaseError> =>
    db
      .transaction(() => work)
      .pipe(
        Effect.catchTag("SqlError", (cause) =>
          Effect.fail(new Database.DatabaseError({ operation, cause })),
        ),
      );

  const put = (kind: (typeof kinds)[number], id: number, value: Instrument | Country) =>
    db
      .insert(dictionary)
      .values({ kind, id: String(id), data: JSON.stringify(value) })
      .onConflictDoUpdate({
        target: [dictionary.kind, dictionary.id],
        set: { data: sql`excluded.data` },
      })
      .pipe(failed("write the dictionary"));

  const isEmpty = db
    .select({ id: dictionary.id })
    .from(dictionary)
    .limit(1)
    .pipe(
      Effect.map((rows) => rows.length === 0),
      failed("look the dictionary up"),
    );

  /**
   * The last stored rate of every currency that has one, by skipping along the `(instrument, date)` primary key: it
   * reads as many rows as there are currencies, however long the history.
   */
  const latestRates = db
    .all<{ readonly instrument: number; readonly rate: string }>(sql`
      WITH RECURSIVE inst(id) AS (
        SELECT min(instrument) FROM rates
        UNION ALL
        SELECT (SELECT min(instrument) FROM rates WHERE instrument > id)
        FROM inst WHERE id IS NOT NULL
      )
      SELECT r.instrument AS instrument, r.rate AS rate
      FROM inst
      JOIN rates r ON r.instrument = inst.id
        AND r.date = (SELECT max(date) FROM rates WHERE instrument = inst.id)
    `)
    .pipe(
      Effect.map(
        (rows) => new Map(rows.map((row) => [Number(row.instrument), parseRate(row.rate)])),
      ),
      failed("read exchange rates"),
    );

  /** The stored currencies by their code. */
  const storedInstruments = db
    .select({ data: dictionary.data })
    .from(dictionary)
    .where(eq(dictionary.kind, "instrument"))
    .pipe(
      failed("read the currencies"),
      Effect.map(
        (rows) =>
          new Map(
            rows
              .map(({ data }) => decodeInstrument(data))
              .filter(({ shortTitle }) => currencyCodes.has(shortTitle))
              .map((instrument) => [instrument.shortTitle, instrument]),
          ),
      ),
    );

  /**
   * Brings the currencies in line with their rates. RUB is always there; another one is written once it has a positive
   * rate, for an app refuses a currency without. A stored one keeps its id, title and symbol, and `changed` moves only
   * with the rate.
   */
  const refreshInstruments = Effect.gen(function* () {
    const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    const stored = yield* storedInstruments;
    const known = yield* latestRates;
    for (const { code, name, num, symbol } of currencies) {
      const existing = stored.get(code);
      const id = existing?.id ?? num;
      const rate = code === "RUB" ? 1 : known.get(id);
      if (rate === undefined || !(rate > 0) || existing?.rate === rate) {
        continue;
      }
      const instrument: Instrument = {
        id,
        title: existing?.title ?? name,
        shortTitle: code,
        symbol: existing?.symbol ?? symbol,
        rate,
        changed: now,
      };
      yield* put("instrument", id, instrument);
    }
    published = undefined;
    histories.of.clear();
  });

  const seed = Effect.gen(function* () {
    if (!(yield* isEmpty)) {
      return false;
    }
    yield* refreshInstruments;
    for (const country of countries) {
      yield* put("country", country.num, {
        id: country.num,
        title: country.name,
        // The currency's id whether or not it is stored yet; 0 for no currency.
        currency: numericCode(country.currency) ?? 0,
        domain: domain(country),
      });
    }
    return true;
  });

  return Dictionary.of({
    // Looked up outside a transaction first, so that a server that starts reads one row.
    seedIfEmpty: Effect.flatMap(isEmpty, (empty) =>
      empty ? transaction("fill the dictionary", seed) : Effect.succeed(false),
    ),
    instrumentId: Effect.fn("Dictionary.instrumentId")(function* (code: string) {
      return (yield* storedInstruments).get(code)?.id;
    }),
    history: Effect.fn("Dictionary.history")(function* (instrument: number) {
      const version = yield* dataVersion.current;
      if (histories.version !== version) {
        histories = { version, of: new Map() };
      }
      const known = histories.of.get(instrument);
      if (known !== undefined) {
        return known;
      }
      const rows = yield* db
        .select({ date: rates.date, rate: rates.rate })
        .from(rates)
        .where(eq(rates.instrument, instrument))
        .orderBy(asc(rates.date))
        .pipe(failed("read a rate's history"));
      const history = rows.map(({ date, rate }) => [date, parseRate(rate)] as const);
      // Only what there is: an id made up by a caller must not stay in memory.
      if (history.length > 0) {
        histories.of.set(instrument, history);
      }
      return history;
    }),
    document: Effect.gen(function* () {
      const version = yield* dataVersion.current;
      if (published?.version === version) {
        return published;
      }
      const rows = yield* db
        .select()
        .from(dictionary)
        .orderBy(asc(dictionary.kind), asc(dictionary.id))
        .pipe(failed("read the dictionary"));
      // The stored documents are JSON already.
      const text = `{${kinds
        .map((kind) => {
          const list = rows.filter((row) => row.kind === kind).map(({ data }) => data);
          return `"${kind}":[${list.join(",")}]`;
        })
        .join(",")}}`;
      const etag = `"${createHash("sha256").update(text).digest("base64url").slice(0, 22)}"`;
      published = { version, text, etag };
      return published;
    }),
    storeRates: Effect.fn("Dictionary.storeRates")(function* (date, given) {
      return yield* transaction(
        "store exchange rates",
        Effect.gen(function* () {
          const stored = yield* storedInstruments;
          const rows = currencies.flatMap(({ code, num }) => {
            const rate = given.get(code);
            return rate === undefined || code === "RUB"
              ? []
              : [{ instrument: stored.get(code)?.id ?? num, date, rate }];
          });
          // A Durable Object takes 100 bound parameters a statement. A rate that did not move is not written again.
          for (let offset = 0; offset < rows.length; offset += 33) {
            yield* db
              .insert(rates)
              .values(rows.slice(offset, offset + 33))
              .onConflictDoUpdate({
                target: [rates.instrument, rates.date],
                set: { rate: sql`excluded.rate` },
                setWhere: sql`${rates.rate} IS NOT excluded.rate`,
              })
              .pipe(failed("store exchange rates"));
          }
          yield* refreshInstruments;
          return rows.length;
        }),
      );
    }),
  });
});

export const layer = Layer.effect(Dictionary, make);

/** Fills an empty dictionary when the server starts. */
export const layerSeed = Layer.effectDiscard(
  Effect.gen(function* () {
    const dictionary = yield* Dictionary;
    if (yield* dictionary.seedIfEmpty) {
      yield* Effect.logInfo("Dictionary seeded");
    }
  }),
);
