import { describe, expect, it } from "vite-plus/test";

import {
  amountInputText,
  change,
  convert,
  convertAtRate,
  CurrencyMismatchError,
  evaluateAmount,
  exchangeQuote,
  formatMoney,
  formatMoneyParts,
  fromUnits,
  money,
  parseAmount,
  impliedQuote,
  medianMoney,
  quoteAtRate,
  ratio,
  sumConverted,
  subtractMoney,
  sumMoney,
  toDecimalString,
  toUnits,
  totalConverted,
  transactionKind,
  transactionLegs,
  UnknownInstrumentError,
} from "./money.ts";
import type { Rate } from "./money.ts";

const USD = 1;
const RUB = 2;
const KZT = 10_543;
const USDT = 90_001;
const rates = new Map<number, Rate>([
  [USD, { id: USD, rate: 80.5, changed: 2000 }],
  [RUB, { id: RUB, rate: 1, changed: 10 }],
  [KZT, { id: KZT, rate: 0.1612, changed: 1000 }],
  [USDT, { id: USDT, rate: 80.3, changed: 3000 }],
]);
const NBSP = " ";

describe("units", () => {
  it("parses ZenMoney amounts exactly through the decimal string and sums as integers", () => {
    expect(toUnits(12_450.5)).toBe(124_505_000);
    expect(toUnits(23_456.78)).toBe(234_567_800);
    expect(toUnits(0.0001)).toBe(1);
    expect(toUnits(-350_000)).toBe(-3_500_000_000);
    expect(toUnits(1e-7)).toBe(0);
    // 0.1 + 0.2 !== 0.3 in floats
    expect(sumMoney(KZT, [money(0.1, KZT), money(0.2, KZT)])).toEqual(money(0.3, KZT));
    expect(fromUnits(toUnits(6041.67))).toBe(6041.67);
    expect(toDecimalString(-124_505_001)).toBe("-12450.5001");
    expect(toDecimalString(0)).toBe("0");
  });

  it("parses user input with either decimal separator and grouping", () => {
    expect(parseAmount("1 234,56")).toBe(toUnits(1234.56));
    expect(parseAmount("1,234.56")).toBe(toUnits(1234.56));
    expect(parseAmount("1.234,56")).toBe(toUnits(1234.56));
    expect(parseAmount("1,234,567")).toBe(toUnits(1_234_567));
    expect(parseAmount("12,5")).toBe(toUnits(12.5));
    expect(parseAmount("−7")).toBe(toUnits(7));
    expect(parseAmount("0.00001")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("")).toBeNull();
  });
});

describe("sums and conversion", () => {
  it("refuses to sum amounts of different instruments", () => {
    expect(() => sumMoney(KZT, [money(1, KZT), money(1, USD)])).toThrow(CurrencyMismatchError);
    expect(sumMoney(USD, [])).toEqual({ units: 0, instrument: USD });
  });

  it("converts through RUB prices with one rounding and reports the rate and its date", () => {
    // 18.99 USD -> KZT: 18.99 * 80.5 / 0.1612
    const converted = convert(money(18.99, USD), KZT, rates);
    expect(converted.money).toEqual({ units: 94_832_196, instrument: KZT });
    expect(converted.source).toEqual(money(18.99, USD));
    expect(converted.rate).toBeCloseTo(80.5 / 0.1612, 9);
    // the older of the two rates
    expect(converted.rateDate).toBe(1000);
    // RUB's price is fixed at 1, so its row's age does not date the rate
    expect(convert(money(1, USD), RUB, rates).rateDate).toBe(2000);
    expect(convert(money(5, KZT), KZT, rates)).toEqual({
      money: money(5, KZT),
      source: money(5, KZT),
      rate: 1,
      rateDate: null,
    });
    expect(() => convert(money(1, 999), KZT, rates)).toThrow(UnknownInstrumentError);
  });

  it("sums converted amounts as integers in the target instrument", () => {
    const total = sumConverted(KZT, [money(18.99, USD), money(1000, KZT)], rates);
    expect(total).toEqual({ units: 94_832_196 + toUnits(1000), instrument: KZT });
  });
});

describe("totals and ratios", () => {
  it("names the oldest rate a converted total used, and none when nothing was converted", () => {
    const total = totalConverted(KZT, [money(18.99, USD), money(1, USDT), money(1000, KZT)], rates);
    expect(total.money).toEqual(
      sumConverted(KZT, [money(18.99, USD), money(1, USDT), money(1000, KZT)], rates),
    );
    // KZT's own rate (1000) is older than USD's (2000) and USDT's (3000)
    expect(total.rateDate).toBe(1000);
    expect(totalConverted(KZT, [money(5, KZT)], rates).rateDate).toBeNull();
    expect(totalConverted(KZT, [], rates)).toEqual({
      money: { units: 0, instrument: KZT },
      rateDate: null,
    });
  });

  it("computes shares and changes in one instrument only", () => {
    expect(ratio(money(25, KZT), money(100, KZT))).toBe(0.25);
    expect(ratio(money(25, KZT), money(0, KZT))).toBeNull();
    expect(change(money(104, KZT), money(100, KZT))).toBeCloseTo(0.04);
    expect(change(money(-50, KZT), money(-100, KZT))).toBeCloseTo(0.5);
    expect(change(money(1, KZT), money(0, KZT))).toBeNull();
    expect(() => ratio(money(1, USD), money(1, KZT))).toThrow(CurrencyMismatchError);
  });
});

describe("amount input", () => {
  it("writes an amount for a field the way parseAmount reads it", () => {
    expect(amountInputText(toUnits(31_240.5), "ru")).toBe("31 240,5");
    expect(amountInputText(toUnits(1_000_000), "en")).toBe("1 000 000");
    expect(amountInputText(toUnits(-12.25), "en")).toBe("-12.25");
    for (const locale of ["en", "ru"]) {
      expect(parseAmount(amountInputText(toUnits(31_240.5), locale))).toBe(toUnits(31_240.5));
    }
  });

  it("reads a plain number like parseAmount", () => {
    expect(evaluateAmount("1 234,56")).toBe(parseAmount("1 234,56"));
    expect(evaluateAmount("31240")).toBe(toUnits(31_240));
  });

  it("evaluates arithmetic with precedence and parentheses", () => {
    expect(evaluateAmount("1200+350*2")).toBe(toUnits(1900));
    expect(evaluateAmount("25 000 + 6 240")).toBe(toUnits(31_240));
    expect(evaluateAmount("(120+80)/2")).toBe(toUnits(100));
    expect(evaluateAmount("100 − 30 × 2")).toBe(toUnits(40));
    expect(evaluateAmount("10,5*2")).toBe(toUnits(21));
    expect(evaluateAmount("50-80")).toBe(toUnits(-30));
  });

  it("rounds a quotient once, half away from zero, to 1/10000", () => {
    expect(evaluateAmount("100/3")).toBe(333_333);
    expect(evaluateAmount("2/3")).toBe(6667);
    expect(evaluateAmount("0.1+0.2")).toBe(3000);
  });

  it("refuses anything that is not arithmetic on amounts", () => {
    for (const input of ["", "  ", "1+", "*2", "(1+2", "1+2)", "2/0", "alert(1)", "1e5", "1++2"]) {
      expect(evaluateAmount(input)).toBeNull();
    }
    expect(evaluateAmount("999999999999*999999999999")).toBeNull();
  });
});

describe("formatting", () => {
  it("puts the narrow symbol after the number in every locale, with a space for thousands", () => {
    expect(formatMoney(money(26_320.5, KZT), { shortTitle: "KZT" }, "ru")).toBe(
      `26${NBSP}320,50${NBSP}₸`,
    );
    expect(formatMoney(money(26_320.5, KZT), { shortTitle: "KZT" }, "en")).toBe(
      `26${NBSP}320.50${NBSP}₸`,
    );
    expect(formatMoney(money(1234.5, USD), { shortTitle: "USD" }, "ru")).toBe(
      `1${NBSP}234,50${NBSP}$`,
    );
  });

  it("never shows a zero fraction: whole amounts have no minor units", () => {
    expect(formatMoney(money(37_300, KZT), { shortTitle: "KZT" }, "en")).toBe(
      `37${NBSP}300${NBSP}₸`,
    );
    expect(formatMoney(money(5000, KZT), { shortTitle: "KZT" }, "ru")).toBe(`5${NBSP}000${NBSP}₸`);
    expect(formatMoney(money(0, KZT), { shortTitle: "KZT" }, "en")).toBe(`0${NBSP}₸`);
    // rounding to the shown digits can make a whole amount
    expect(formatMoney(money(1.999, USD), { shortTitle: "USD" }, "en")).toBe(`2${NBSP}$`);
    // a non-zero fraction keeps both digits
    expect(formatMoney(money(61.4, USDT), { shortTitle: "USDT" }, "ru")).toBe(`61,40${NBSP}USDT`);
  });

  it("uses U+2212 for negatives and + only when asked", () => {
    expect(formatMoney(money(-2.5, USD), { shortTitle: "USD" }, "en")).toBe(`−2.50${NBSP}$`);
    expect(formatMoney(money(2, USD), { shortTitle: "USD" }, "en")).toBe(`2${NBSP}$`);
    expect(formatMoney(money(2, USD), { shortTitle: "USD" }, "en", { sign: "always" })).toBe(
      `+2${NBSP}$`,
    );
    expect(formatMoney(money(0, USD), { shortTitle: "USD" }, "en", { sign: "always" })).toBe(
      `0${NBSP}$`,
    );
  });

  it("labels ZenMoney's BTC as the micro-bitcoin it counts", () => {
    expect(formatMoney(money(100_000, 90_003), { shortTitle: "BTC" }, "en")).toBe(
      `100${NBSP}000${NBSP}µBTC`,
    );
  });

  it("shows codes Intl does not know after the number", () => {
    expect(formatMoney(money(-2.25, USDT), { shortTitle: "USDT" }, "en")).toBe(`−2.25${NBSP}USDT`);
  });

  it("uses the currency code for the Kyrgyz som across locales", () => {
    for (const locale of ["en", "ru", "kk"]) {
      expect(formatMoney(money(1, 417), { shortTitle: "KGS" }, locale)).toBe(`1${NBSP}KGS`);
    }
  });

  it("rounds half away from zero in integers, never through a float", () => {
    // 1.005 is 1.00499999... as a float
    expect(formatMoney(money(1.005, USD), { shortTitle: "USD" }, "en")).toBe(`1.01${NBSP}$`);
    expect(formatMoney(money(-1234.565, KZT), { shortTitle: "KZT" }, "ru")).toBe(
      `−1${NBSP}234,57${NBSP}₸`,
    );
  });

  it("splits the parts of an amount", () => {
    expect(formatMoneyParts(money(26_320.5, KZT), { shortTitle: "KZT" }, "ru")).toEqual({
      sign: "",
      prefix: "",
      integer: `26${NBSP}320`,
      fraction: ",50",
      suffix: `${NBSP}₸`,
    });
    expect(formatMoneyParts(money(-61, USD), { shortTitle: "USD" }, "en")).toEqual({
      sign: "−",
      prefix: "",
      integer: "61",
      fraction: "",
      suffix: `${NBSP}$`,
    });
  });
});

const legs = (
  incomeAccount: string,
  outcomeAccount: string,
  income: number,
  outcome: number,
  incomeInstrument = KZT,
) => ({
  incomeAccount,
  outcomeAccount,
  income,
  outcome,
  incomeInstrument,
  outcomeInstrument: KZT,
});

describe("classification", () => {
  const accounts = new Map([
    ["card", { type: "ccard" }],
    ["usd", { type: "ccard" }],
    ["debt", { type: "debt" }],
  ]);

  it("tells income, expense, transfer and debt apart by shape", () => {
    expect(transactionKind(legs("card", "card", 0, 100), accounts)).toBe("expense");
    expect(transactionKind(legs("card", "card", 100, 0), accounts)).toBe("income");
    // a transfer is never income or expense, also across currencies
    expect(transactionKind(legs("usd", "card", 100, 49_500, USD), accounts)).toBe("transfer");
    expect(transactionKind(legs("debt", "card", 100, 100), accounts)).toBe("debt");
    expect(transactionKind(legs("card", "debt", 100, 100), accounts)).toBe("debt");
  });

  it("gives both legs of a cross-currency transfer with their own instruments", () => {
    expect(transactionLegs(legs("usd", "card", 61.4, 27_750, USDT))).toEqual({
      outcome: money(27_750, KZT),
      income: money(61.4, USDT),
    });
  });
});

describe("convertAtRate", () => {
  it("rounds once, half away from zero, symmetric in sign", () => {
    expect(convertAtRate({ units: 10_000, instrument: USD }, KZT, 500.25)).toEqual({
      units: 5_002_500,
      instrument: KZT,
    });
    expect(convertAtRate({ units: 5, instrument: USD }, KZT, 0.5)).toEqual({
      units: 3,
      instrument: KZT,
    });
    expect(convertAtRate({ units: -5, instrument: USD }, KZT, 0.5)).toEqual({
      units: -3,
      instrument: KZT,
    });
  });

  it("keeps an amount already in the target and refuses a rate that is not a price", () => {
    const value = { units: 42, instrument: KZT };
    expect(convertAtRate(value, KZT, 7)).toBe(value);
    expect(() => convertAtRate({ units: 1, instrument: USD }, KZT, 0)).toThrow(RangeError);
  });

  it("subtracts in one instrument only", () => {
    expect(subtractMoney({ units: 10, instrument: KZT }, { units: 4, instrument: KZT })).toEqual({
      units: 6,
      instrument: KZT,
    });
    expect(() =>
      subtractMoney({ units: 10, instrument: KZT }, { units: 4, instrument: USD }),
    ).toThrow(CurrencyMismatchError);
  });
});

describe("exchangeQuote", () => {
  const BTC = 90_002;
  const withBtc = new Map(rates).set(BTC, { id: BTC, rate: 6_000_000, changed: 4000 });
  const cur = { shortTitle: "KZT" };

  it("prices one unit of a dearer currency in the main one, from ZenMoney's RUB prices", () => {
    const q = exchangeQuote(USD, KZT, rates);
    // 80.5 RUB per USD over 0.1612 RUB per KZT
    expect(q.quantity).toEqual(money(1, USD));
    expect(q.value).toEqual({ units: Math.round((10_000 * 80.5) / 0.1612), instrument: KZT });
    expect(formatMoney(q.value, cur, "en")).toBe(`499.38${NBSP}₸`);
    expect(q.rateDate).toBe(1000);
  });

  it("scales a cheap currency up by tens so the value keeps its digits", () => {
    const q = exchangeQuote(KZT, USD, rates);
    // 1 KZT is 0.002 USD: 1 000 KZT is 2.00 USD
    expect(q.quantity).toEqual(money(1000, KZT));
    expect(q.value).toEqual({ units: Math.round((10_000_000 * 0.1612) / 80.5), instrument: USD });
  });

  it("keeps one unit of a very dear one", () => {
    const q = exchangeQuote(BTC, KZT, withBtc);
    expect(q.quantity).toEqual(money(1, BTC));
    expect(formatMoney(q.value, cur, "en")).toBe(`37${NBSP}220${NBSP}843.67${NBSP}₸`);
  });
});

describe("quoteAtRate", () => {
  it("quotes a known price as exchangeQuote does, scaled for a cheap currency", () => {
    expect(quoteAtRate(USD, KZT, 512.1)).toEqual({
      quantity: money(1, USD),
      value: money(512.1, KZT),
    });
    // 1 ₸ at 0.00195 $ rounds to nothing: 1 000 ₸ is 1.95 $
    expect(quoteAtRate(KZT, USD, 0.00195)).toEqual({
      quantity: money(1000, KZT),
      value: money(1.95, USD),
    });
  });
});

describe("impliedQuote", () => {
  it("quotes what an exchange implies from the dearer side", () => {
    // 27 750 ₸ left, 61.40 $ arrived: 1 $ = 451.95 ₸, whichever way the money went
    const quote = { quantity: money(1, USD), value: money(451.9544, KZT) };
    expect(impliedQuote(money(27_750, KZT), money(61.4, USD))).toEqual(quote);
    expect(impliedQuote(money(61.4, USD), money(27_750, KZT))).toEqual(quote);
    expect(impliedQuote(money(0, KZT), money(61.4, USD))).toBeNull();
  });
});

describe("medianMoney", () => {
  it("is the middle one, or halfway between the two in the middle", () => {
    const of = (...amounts: Array<number>) =>
      medianMoney(
        KZT,
        amounts.map((amount) => money(amount, KZT)),
      );
    expect(of(900, 10, 20)).toEqual(money(20, KZT));
    expect(of(900, 10, 20, 30)).toEqual(money(25, KZT));
    expect(of()).toBeNull();
  });
});
