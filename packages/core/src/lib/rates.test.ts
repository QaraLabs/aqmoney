import { describe, expect, it } from "vite-plus/test";

import { UnknownInstrumentError } from "./money.ts";
import {
  buildRateTable,
  convertAt,
  dayNumber,
  eachDay,
  noteOf,
  quoteAt,
  rateCode,
  sampleDates,
  sampleStep,
  shiftDate,
} from "./rates.ts";

const USD = 1;
const RUB = 2;
const KZT = 10_543;
const USDT = 90_001;
const ODD = 90_002;
const TODAY = "2026-12-05";
// noon UTC of 2026-12-01
const changed = Date.UTC(2026, 11, 1, 12) / 1000;
const instruments = [
  { id: USD, shortTitle: "USD", rate: 80, changed },
  { id: RUB, shortTitle: "RUB", rate: 1, changed },
  { id: KZT, shortTitle: "KZT", rate: 0.16, changed },
  { id: USDT, shortTitle: "USDT", rate: 80, changed },
  { id: ODD, shortTitle: "Bonus points", rate: 0.5, changed },
];
const day = (date: string, rates: Record<string, number>) => ({
  date,
  rates: new Map(Object.entries(rates)),
});
// base KZT: the source quotes units of each code per one tenge
const table = buildRateTable({
  base: KZT,
  instruments,
  days: [
    day("2026-01-01", { usd: 0.002, rub: 0.2 }),
    day("2026-01-08", { usd: 0.0025, rub: 0.25, usdt: 0.0025 }),
  ],
  maxAgeDays: 14,
  today: TODAY,
});

describe("rate table", () => {
  it("prices ZenMoney's BTC, which counts micro-bitcoin, from the source's whole coin", () => {
    const BTC = 90_003;
    // ZenMoney: one µBTC is 4.94 ₽; the source: one tenge is 1/27 000 000 of a coin
    const coins = [...instruments, { id: BTC, shortTitle: "BTC", rate: 4.94, changed }];
    const inTenge = buildRateTable({
      base: KZT,
      instruments: coins,
      days: [day("2026-12-01", { btc: 1 / 27_000_000 })],
      maxAgeDays: 7,
      today: TODAY,
    });
    expect(quoteAt(inTenge, BTC, "2026-12-01").rate).toBeCloseTo(27, 9);
    // the current rate agrees: 4.94 ₽ / 0.16 ₽ per tenge
    expect(quoteAt(inTenge, BTC, "2026-12-20").rate).toBeCloseTo(30.875, 9);
    // and in a µBTC base, the tenge is priced per µBTC
    const inBtc = buildRateTable({
      base: BTC,
      instruments: coins,
      days: [day("2026-12-01", { kzt: 27_000_000 })],
      maxAgeDays: 7,
      today: TODAY,
    });
    expect(quoteAt(inBtc, KZT, "2026-12-01").rate).toBeCloseTo(1 / 27, 12);
  });

  it("turns the source's units per base into the price of one unit in the base", () => {
    expect(quoteAt(table, USD, "2026-01-01")).toEqual({
      rate: 500,
      rateDate: "2026-01-01",
      source: "historical",
    });
    expect(quoteAt(table, USD, "2026-01-10")).toEqual({
      rate: 400,
      rateDate: "2026-01-08",
      source: "historical",
    });
  });

  it("looks back past a day that lacks the currency, within the age limit", () => {
    expect(quoteAt(table, USDT, "2026-01-09").rateDate).toBe("2026-01-08");
    expect(quoteAt(table, RUB, "2026-01-07")).toMatchObject({ rate: 5, rateDate: "2026-01-01" });
  });

  it("falls back to ZenMoney's current rate, marked, before coverage, after the age limit, or for an unknown code", () => {
    const current = { rate: 500, rateDate: "2026-12-01", source: "current" };
    expect(quoteAt(table, USD, "2025-12-31")).toEqual(current);
    expect(quoteAt(table, USD, "2026-01-23")).toEqual(current);
    expect(quoteAt(table, USDT, "2026-01-05")).toEqual(current);
    expect(quoteAt(table, ODD, "2026-01-08")).toMatchObject({ rate: 3.125, source: "current" });
  });

  it("values today and later at ZenMoney's current rate, even when the source has a rate for the day", () => {
    const withToday = buildRateTable({
      base: KZT,
      instruments,
      days: [day("2026-12-04", { usd: 0.0021 }), day(TODAY, { usd: 0.0021 })],
      maxAgeDays: 7,
      today: TODAY,
    });
    const now = { rate: 500, rateDate: "2026-12-01", source: "today" };
    expect(quoteAt(withToday, USD, TODAY)).toEqual(now);
    expect(quoteAt(withToday, USD, "2026-12-31")).toEqual(now);
    expect(quoteAt(withToday, USD, "2026-12-04").source).toBe("historical");
    // today's rate is the intended one, not a fallback: it does not mark a total as approximate
    expect(noteOf([convertAt({ units: 1, instrument: USD }, TODAY, withToday)]).currentRate).toBe(
      false,
    );
  });

  it("needs no rate for the base and throws for an instrument nobody knows", () => {
    expect(quoteAt(table, KZT, "2020-01-01")).toEqual({ rate: 1, rateDate: null, source: "same" });
    expect(() => quoteAt(table, 424_242, "2026-01-01")).toThrow(UnknownInstrumentError);
  });

  it("degrades to current rates when nothing was fetched", () => {
    const offline = buildRateTable({
      base: KZT,
      instruments,
      days: [],
      maxAgeDays: 8,
      today: TODAY,
    });
    expect(quoteAt(offline, USD, "2026-01-01").source).toBe("current");
  });

  it("converts at the date's rate and names it", () => {
    const valued = convertAt({ units: 1_000_000, instrument: USD }, "2026-01-02", table);
    expect(valued).toEqual({
      money: { units: 500_000_000, instrument: KZT },
      source: { units: 1_000_000, instrument: USD },
      rate: 500,
      rateDate: "2026-01-01",
      rateSource: "historical",
    });
    expect(noteOf([valued, convertAt({ units: 1, instrument: USD }, "2025-01-01", table)])).toEqual(
      {
        rateDate: "2026-01-01",
        currentRate: true,
      },
    );
  });

  it("accepts only codes the source can have", () => {
    expect(rateCode({ shortTitle: "USDT" })).toBe("usdt");
    expect(rateCode({ shortTitle: "Bonus points" })).toBeNull();
  });
});

describe("calendar days and sampling", () => {
  it("does calendar arithmetic without time zones", () => {
    expect(shiftDate("2024-02-28", 1)).toBe("2024-02-29");
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(eachDay("2026-12-30", "2027-01-02")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });

  it("samples daily up to 60 days, weekly for a year, at most 62 dates, anchored on the day number", () => {
    expect(sampleDates("2026-11-01", "2026-11-30")).toHaveLength(30);
    expect(sampleStep("2025-12-03", "2026-12-03")).toBe(7);
    const year = sampleDates("2025-12-03", "2026-12-03");
    expect(year.length).toBeLessThanOrEqual(62);
    expect(year[0]).toBe("2025-12-03");
    expect(year.at(-1)).toBe("2026-12-03");
    // the inner dates do not move when the period moves a day
    const next = sampleDates("2025-12-04", "2026-12-04");
    expect(
      next
        .slice(1, -1)
        .filter((d) => d < "2026-12-03")
        .every((d) => year.includes(d)),
    ).toBe(true);
    expect(year.slice(1, -1).every((d) => dayNumber(d) % 7 === 0)).toBe(true);
    expect(sampleDates("2016-01-01", "2026-12-03").length).toBeLessThanOrEqual(62);
    expect(sampleDates("2026-01-02", "2026-01-01")).toEqual([]);
  });
});
