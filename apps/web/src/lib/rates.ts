import { isoDate } from "./month.ts";
import { convertAtRate, UnknownInstrumentError } from "./money.ts";
import type { CurrencyInfo, InstrumentId, Money, Rate } from "./money.ts";

// Exchange rates by date, for screens that value the past (Net worth, Breakdown). ZenMoney keeps only today's
// rate per instrument, so historical rates come from a public source of daily rates (`#/shared/api/rates`). This
// module is the pure part: the table those day sets build, the lookup of the rate for a date, conversion at that
// rate, and the sampling of a period into chart points.
//
// Today (and any later date) converts at ZenMoney's current rate, the one the accounts panel and the balances use, so
// a total read today is the same figure on every screen. The daily source prices only past days.
//
// Every rate says where it came from. A historical rate names its own date. When there is none for a past date
// (offline, a failed request, a date before the source's coverage, a currency the source does not list) the lookup
// falls back to ZenMoney's current rate and marks it `current`, so the UI can say that a point was valued at today's
// rate. Mixing the two silently would make an old balance look like it moved with the market.
//
// Dates are local calendar dates 'YYYY-MM-DD', as ZenMoney stores them.

/**
 * How an amount reached the display currency. `same`: it was already in it. `transfer`: the rate a cross-currency
 * transfer implies (its two legs). `historical`: the market rate of `rateDate`. `today`: ZenMoney's current rate,
 * the rate of today and later on every screen. `current`: ZenMoney's current rate for a past date, because no
 * historical rate was available for it.
 */
export type RateSource = "same" | "transfer" | "historical" | "today" | "current";

/** One day's rates from the source: units of `code` per one unit of the base currency, codes in lowercase. */
export interface RatesDay {
  readonly date: string;
  readonly rates: ReadonlyMap<string, number>;
}

export interface RateTable {
  /** The instrument every rate is a price in: the display currency. */
  readonly base: InstrumentId;
  /** Dates that have a historical rate set, ascending. */
  readonly dates: ReadonlyArray<string>;
  /** Price of one unit of each instrument in `base`, by date. */
  readonly historical: ReadonlyMap<string, ReadonlyMap<InstrumentId, number>>;
  /** ZenMoney's current price in `base` and the date of that rate: today's rate, and the fallback for past days. */
  readonly current: ReadonlyMap<InstrumentId, { readonly rate: number; readonly date: string }>;
  /** The local date from which on `current` is the rate. */
  readonly today: string;
  /** A historical rate older than this many days before the asked date is not used; the current one is. */
  readonly maxAgeDays: number;
}

export interface RateQuote {
  /** Units of the base per unit of the instrument; 1 for the base itself. */
  readonly rate: number;
  /** The date the rate is from; null for `same`. */
  readonly rateDate: string | null;
  readonly source: Exclude<RateSource, "transfer">;
}

/** The ISO code the rate source uses for an instrument, or null when it cannot be one (the source uses [a-z0-9]). */
export function rateCode(instrument: CurrencyInfo): string | null {
  const code = instrument.shortTitle.toLowerCase();
  return /^[a-z0-9]{2,10}$/.test(code) ? code : null;
}

/**
 * How many of the source's units one ZenMoney unit is. ZenMoney's BTC counts micro-bitcoin: its apps show µBTC,
 * balances are in µBTC, and its rate is the price of one µBTC. The source quotes whole coins.
 */
const SOURCE_UNITS = new Map(Object.entries({ btc: 1e-6 }));
const sourceUnits = (code: string | null) => (code === null ? 1 : (SOURCE_UNITS.get(code) ?? 1));

/**
 * A rate table in `base` from fetched day sets and ZenMoney's instruments (for codes and current rates). Days whose
 * set lacks an instrument simply have no rate for it; `quoteAt` then looks further back or falls back.
 */
export function buildRateTable({
  base,
  instruments,
  days,
  maxAgeDays,
  today,
}: {
  readonly base: InstrumentId;
  readonly instruments: Iterable<Rate & CurrencyInfo>;
  readonly days: Iterable<RatesDay>;
  readonly maxAgeDays: number;
  readonly today: string;
}): RateTable {
  const list = [...instruments];
  const baseRow = list.find((i) => i.id === base);
  const current = new Map<InstrumentId, { rate: number; date: string }>();
  if (baseRow) {
    for (const i of list) {
      // ZenMoney prices are in RUB, so the price in `base` is the ratio of the two. Its date is the older row's, as
      // in `convert`, skipping RUB whose fixed price of 1 does not age.
      const dated = [i, baseRow].flatMap((r) => (r.rate !== 1 ? [r.changed] : []));
      const changed = dated.length > 0 ? Math.min(...dated) : i.changed;
      current.set(i.id, {
        rate: i.rate / baseRow.rate,
        date: isoDate(new Date(changed * 1000)),
      });
    }
  }
  const historical = new Map<string, Map<InstrumentId, number>>();
  const baseUnits = sourceUnits(baseRow ? rateCode(baseRow) : null);
  for (const day of days) {
    const prices = historical.get(day.date) ?? new Map<InstrumentId, number>();
    for (const i of list) {
      if (i.id === base) {
        continue;
      }
      const code = rateCode(i);
      const perBase = code === null ? undefined : day.rates.get(code);
      // the source quotes units of the instrument per one base unit; the table keeps the price of one
      // ZenMoney unit, so a µBTC on either side is scaled from the source's whole coin
      if (perBase !== undefined && perBase > 0 && Number.isFinite(perBase)) {
        prices.set(i.id, sourceUnits(code) / baseUnits / perBase);
      }
    }
    historical.set(day.date, prices);
  }
  return {
    base,
    dates: [...historical.keys()].sort(),
    historical,
    current,
    today,
    maxAgeDays,
  };
}

/**
 * The rate of `instrument` for `date`. Today or later: ZenMoney's current rate (`today`). Before: the nearest
 * historical rate on or before it within `maxAgeDays`, else ZenMoney's current rate (marked `current`). Throws
 * UnknownInstrumentError when there is no rate.
 */
export function quoteAt(table: RateTable, instrument: InstrumentId, date: string): RateQuote {
  if (instrument === table.base) {
    return { rate: 1, rateDate: null, source: "same" };
  }
  if (date >= table.today) {
    const now = table.current.get(instrument);
    if (!now) {
      throw new UnknownInstrumentError(instrument);
    }
    return { rate: now.rate, rateDate: now.date, source: "today" };
  }
  const oldest = shiftDate(date, -table.maxAgeDays);
  // last index with dates[i] <= date
  let low = 0;
  let high = table.dates.length - 1;
  let index = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if ((table.dates[mid] ?? "") <= date) {
      index = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  for (let i = index; i >= 0; i--) {
    const day = table.dates[i] ?? "";
    if (day < oldest) {
      break;
    }
    const rate = table.historical.get(day)?.get(instrument);
    if (rate !== undefined) {
      return { rate, rateDate: day, source: "historical" };
    }
  }
  const fallback = table.current.get(instrument);
  if (!fallback) {
    throw new UnknownInstrumentError(instrument);
  }
  return { rate: fallback.rate, rateDate: fallback.date, source: "current" };
}

/** An amount in the display currency with the rate that made it. */
export interface Valued {
  readonly money: Money;
  /** The native amount it came from. */
  readonly source: Money;
  /** Display units per native unit. */
  readonly rate: number;
  readonly rateDate: string | null;
  readonly rateSource: RateSource;
}

/** `value` in the table's base at the rate for `date`. */
export function convertAt(value: Money, date: string, table: RateTable): Valued {
  const quote = quoteAt(table, value.instrument, date);
  return {
    money: convertAtRate(value, table.base, quote.rate),
    source: value,
    rate: quote.rate,
    rateDate: quote.rateDate,
    rateSource: quote.source,
  };
}

/**
 * One leg of a transfer in the table's base, signed as `leg` is. When the other leg is already in the base, that leg
 * is the value: the rate the transfer implies is what the user actually got. Otherwise the market rate of `date`.
 */
export function convertLeg(leg: Money, counter: Money, date: string, table: RateTable): Valued {
  if (leg.instrument === table.base || counter.instrument !== table.base || leg.units === 0) {
    return convertAt(leg, date, table);
  }
  return {
    money: { units: Math.sign(leg.units) * Math.abs(counter.units), instrument: table.base },
    source: leg,
    rate: Math.abs(counter.units / leg.units),
    rateDate: date,
    rateSource: "transfer",
  };
}

/** What a converted total needs to say about its rates in a tooltip. */
export interface RateNote {
  /** The oldest rate date used; null when nothing was converted. */
  readonly rateDate: string | null;
  /** Some past part used ZenMoney's current rate because no historical one was available. */
  readonly currentRate: boolean;
}

export const NO_RATES: RateNote = { rateDate: null, currentRate: false };

/** The combined note of several conversions. */
export function noteOf(
  items: Iterable<Pick<Valued, "rateDate" | "rateSource"> | RateNote>,
): RateNote {
  let rateDate: string | null = null;
  let currentRate = false;
  for (const item of items) {
    if (item.rateDate !== null && (rateDate === null || item.rateDate < rateDate)) {
      rateDate = item.rateDate;
    }
    if ("rateSource" in item ? item.rateSource === "current" : item.currentRate) {
      currentRate = true;
    }
  }
  return { rateDate, currentRate };
}

// ---- calendar days ----

const DAY_MS = 86_400_000;

/** Days since 1970-01-01 of a 'YYYY-MM-DD' date; calendar arithmetic, no time zone. */
export function dayNumber(date: string): number {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function dateOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** The date `days` later (earlier when negative). */
export const shiftDate = (date: string, days: number): string => dateOfDay(dayNumber(date) + days);

/** Every date from `first` to `last`, both inclusive. */
export function eachDay(first: string, last: string): Array<string> {
  const out: Array<string> = [];
  for (let d = dayNumber(first), end = dayNumber(last); d <= end; d++) {
    out.push(dateOfDay(d));
  }
  return out;
}

/**
 * How far back a date may look for a rate. The source has every day, weekends too; this covers the newest days, which
 * it publishes a day late, and a holiday a source skips. Older than this, a date takes the current rate, marked.
 */
export const MAX_RATE_AGE_DAYS = 7;

// ---- sampling ----

/** A chart over a period gets at most about this many points. */
export const MAX_SAMPLES = 60;

/** Days between two samples of a period: 1 up to 60 days, 2 for a quarter, 7 for a year, ~monthly beyond 5 years. */
export const sampleStep = (first: string, last: string): number =>
  Math.max(1, Math.ceil((dayNumber(last) - dayNumber(first) + 1) / MAX_SAMPLES));

/**
 * The dates a period's chart is drawn on: both ends, plus every date whose day number is a multiple of the step.
 * Anchoring on the day number (not on the period's start) keeps the same points from one day to the next. At most
 * MAX_SAMPLES + 2 dates: daily up to 60 days, every other day for 3 months, weekly (53 + 2) for a year.
 */
export function sampleDates(first: string, last: string): Array<string> {
  if (last < first) {
    return [];
  }
  const step = sampleStep(first, last);
  const start = dayNumber(first);
  const end = dayNumber(last);
  const days = new Set<number>([start, end]);
  for (let d = Math.ceil(start / step) * step; d <= end; d += step) {
    days.add(d);
  }
  return [...days].sort((a, b) => a - b).map(dateOfDay);
}
