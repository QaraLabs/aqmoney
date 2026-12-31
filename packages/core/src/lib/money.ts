import { numberFormat, numberLocale } from "./intl.ts";

// The one money module. Every amount is an integer count of 1/10000 of the major unit (ZenMoney amounts have at most
// 4 decimals), so sums are exact integer additions and never touch float rounding (safe up to ~9e11 major units).
// An amount always travels with its instrument; amounts of different instruments are never added, and converting is
// explicit and reports the rate and the date of that rate.
//
// This module is structural on purpose: it reads only the few instrument and transaction fields it needs, so it does
// not depend on the API layer.

/** Integer 1/10000 units of the major unit. */
export type Units = number;
export const SCALE = 10_000;

/** ZenMoney instrument id (USD 1, RUB 2, EUR 3, KZT 10543, ...). */
export type InstrumentId = number;

export interface Money {
  readonly units: Units;
  readonly instrument: InstrumentId;
}

/** What conversion needs from an instrument row. `rate` is the price of one unit in RUB, as ZenMoney stores it. */
export interface Rate {
  readonly id: InstrumentId;
  readonly rate: number;
  /** Unix seconds of the instrument row's last change: the date of its rate. */
  readonly changed: number;
}

/** What formatting needs from an instrument row. */
export interface CurrencyInfo {
  /** ISO 4217 code for real currencies; some ZenMoney instruments use other codes (USDT). */
  readonly shortTitle: string;
}

export class CurrencyMismatchError extends Error {
  readonly expected: InstrumentId;
  readonly actual: InstrumentId;
  constructor(expected: InstrumentId, actual: InstrumentId) {
    super(
      `Cannot add instrument ${actual} to a sum in instrument ${expected} without converting it`,
    );
    this.name = "CurrencyMismatchError";
    this.expected = expected;
    this.actual = actual;
  }
}

export class UnknownInstrumentError extends Error {
  readonly instrument: InstrumentId;
  constructor(instrument: InstrumentId) {
    super(`Unknown instrument ${instrument}`);
    this.name = "UnknownInstrumentError";
    this.instrument = instrument;
  }
}

// ---- units ----

/** Exact conversion of a ZenMoney JSON amount, through its decimal string. */
export function toUnits(amount: number): Units {
  const match = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(String(amount));
  // exponent form or more than 4 decimals never comes from ZenMoney; one rounding is still exact enough and not a sum
  if (!match) {
    return Math.round(amount * SCALE);
  }
  const units = Number(match[2]) * SCALE + Number((match[3] ?? "").padEnd(4, "0"));
  return match[1] ? -units : units;
}

/** Back to a JSON amount for the API; an integer divided by 10^4 prints as the exact decimal. */
export const fromUnits = (units: Units): number => units / SCALE;

/** Decimal string without float rounding, e.g. 124505000 -> '12450.5'. */
export function toDecimalString(units: Units): string {
  const abs = Math.abs(units);
  const fraction = String(abs % SCALE)
    .padStart(4, "0")
    .replace(/0+$/, "");
  return `${units < 0 ? "-" : ""}${Math.trunc(abs / SCALE)}${fraction ? `.${fraction}` : ""}`;
}

/**
 * User input to units: '1 234,56', '1234.56', '1,234.56', '1.234,56'. With both separators the last one is the
 * decimal point; a lone comma is a decimal comma. The sign is ignored (the editor's tab gives the direction).
 * Null when it is not a number or has more than 4 decimals.
 */
export function parseAmount(input: string): Units | null {
  let s = input.replaceAll(/[\s  '’]/g, "").replace(/^[+\-−]/, "");
  const dec = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  const separator = s[dec];
  // the same separator twice ('1,234,567') is grouping, not a decimal point
  if (separator !== undefined && s.indexOf(separator) !== dec) {
    s = s.replaceAll(separator, "");
  } else if (separator !== undefined) {
    s = `${s.slice(0, dec).replaceAll(/[.,]/g, "")}.${s.slice(dec + 1)}`;
  }
  const match = /^(\d*)(?:\.(\d{0,4}))?$/.exec(s);
  if (!match || (!match[1] && !match[2])) {
    return null;
  }
  return Number(match[1] || 0) * SCALE + Number((match[2] ?? "").padEnd(4, "0"));
}

/** The mark between whole and decimal digits in the reader's language: `,` or `.`. */
export const decimalMark = (locale: string): string =>
  numberFormat(locale, {})
    .formatToParts(1.5)
    .find((p) => p.type === "decimal")?.value ?? ".";

/**
 * An amount as an editable field shows it: grouped with spaces, the locale's decimal mark, no trailing zeros
 * (`31 240,5`). `parseAmount` reads it back to the same units.
 */
export function amountInputText(units: Units, locale: string): string {
  const [integer = "0", fraction] = toDecimalString(units).split(".");
  const grouped = integer.replaceAll(/\B(?=(\d{3})+(?!\d))/g, " ");
  return fraction ? `${grouped}${decimalMark(locale)}${fraction}` : grouped;
}

// ---- money ----

/** A ZenMoney JSON amount with its instrument. */
export const money = (amount: number, instrument: InstrumentId): Money => ({
  units: toUnits(amount),
  instrument,
});

export const negate = (value: Money): Money => ({
  units: -value.units,
  instrument: value.instrument,
});

/**
 * Sum in one instrument. Throws CurrencyMismatchError for any item in another instrument: a total that mixes
 * currencies is a bug, so it fails loudly instead of skipping. Convert first (see `convert`).
 */
export function sumMoney(instrument: InstrumentId, items: Iterable<Money>): Money {
  let units = 0;
  for (const item of items) {
    if (item.instrument !== instrument) {
      throw new CurrencyMismatchError(instrument, item.instrument);
    }
    units += item.units;
  }
  return { units, instrument };
}

export interface Conversion {
  /** The amount in the target instrument. */
  readonly money: Money;
  /** The native amount it came from. */
  readonly source: Money;
  /** Target units per source unit (display only; the conversion itself goes through the RUB prices). */
  readonly rate: number;
  /**
   * Unix seconds the rate is from: the older `changed` of the two instruments, skipping the RUB base (its price is
   * fixed at 1, so its row does not age). Null when nothing was converted. ZenMoney keeps only current rates, so a
   * converted past amount uses today's rate; the UI shows this date next to it.
   */
  readonly rateDate: number | null;
}

/**
 * Converts between instruments with ZenMoney rates: amount_to = amount_from * rate_from / rate_to, rounded once to
 * whole units. Sum converted units, never floats.
 */
export function convert(
  value: Money,
  to: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): Conversion {
  if (value.instrument === to) {
    return { money: value, source: value, rate: 1, rateDate: null };
  }
  const from = rates.get(value.instrument);
  if (!from) {
    throw new UnknownInstrumentError(value.instrument);
  }
  const target = rates.get(to);
  if (!target) {
    throw new UnknownInstrumentError(to);
  }
  const dated = [from, target].flatMap((r) => (r.rate !== 1 ? [r.changed] : []));
  return {
    money: { units: Math.round((value.units * from.rate) / target.rate), instrument: to },
    source: value,
    rate: from.rate / target.rate,
    rateDate: dated.length > 0 ? Math.min(...dated) : null,
  };
}

/**
 * Converts with a known price: `rate` target units per source unit (a historical market rate, or the rate a
 * cross-currency transfer implies). Rounded once to whole units, half away from zero, so converting an amount and its
 * negation gives opposite results. The caller keeps the rate's date and source next to the result.
 */
export function convertAtRate(value: Money, to: InstrumentId, rate: number): Money {
  if (value.instrument === to) {
    return value;
  }
  if (!(rate > 0) || !Number.isFinite(rate)) {
    throw new RangeError(`Invalid rate ${rate}`);
  }
  const units = Math.round(Math.abs(value.units) * rate);
  return { units: value.units < 0 ? -units : units, instrument: to };
}

/** A rate as a reader reads it: `quantity` of one currency is worth `value` of another. */
export interface ExchangeQuote {
  readonly quantity: Money;
  readonly value: Money;
  /** Unix seconds the rate is from (see `Conversion.rateDate`). */
  readonly rateDate: number | null;
}

/**
 * ZenMoney's current rate of `from` in `to` ("1 USD = 499.38 ₸"). When one unit is worth less than
 * one unit of `to`, the quantity grows by powers of ten until it is worth at least one, so the value
 * keeps three significant digits at two decimals ("1 000 ₸ = 2 $") instead of rounding to "0 $".
 */
export function exchangeQuote(
  from: InstrumentId,
  to: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): ExchangeQuote {
  for (let quantity = SCALE; ; quantity *= 10) {
    const conversion = convert({ units: quantity, instrument: from }, to, rates);
    if (conversion.money.units >= SCALE || quantity >= SCALE * 1e9) {
      return {
        quantity: conversion.source,
        value: conversion.money,
        rateDate: conversion.rateDate,
      };
    }
  }
}

/**
 * `exchangeQuote` for a known price: `rate` units of `to` per unit of `from` (a historical market
 * rate, the rate a transfer implies), scaled by powers of ten the same way ("1 000 ₸ = 2 $").
 */
export function quoteAtRate(from: InstrumentId, to: InstrumentId, rate: number) {
  for (let quantity = SCALE; ; quantity *= 10) {
    const value = convertAtRate({ units: quantity, instrument: from }, to, rate);
    if (value.units >= SCALE || quantity >= SCALE * 1e9) {
      return { quantity: { units: quantity, instrument: from }, value };
    }
  }
}

/**
 * The rate two sides of an exchange imply, quoted from the dearer currency ("1 USDT = 451.95 ₸", not
 * "1 ₸ = 0.0022 USDT"). Null unless both sides are positive.
 */
export function impliedQuote(
  outcome: Money,
  income: Money,
): { readonly quantity: Money; readonly value: Money } | null {
  if (outcome.units <= 0 || income.units <= 0) {
    return null;
  }
  return outcome.units >= income.units
    ? quoteAtRate(income.instrument, outcome.instrument, outcome.units / income.units)
    : quoteAtRate(outcome.instrument, income.instrument, income.units / outcome.units);
}

/** `a - b` in one instrument. */
export const subtractMoney = (a: Money, b: Money): Money => sumMoney(a.instrument, [a, negate(b)]);

/** Converts every item to `to` (one rounding each) and sums the integers. */
export function sumConverted(
  to: InstrumentId,
  items: Iterable<Money>,
  rates: ReadonlyMap<InstrumentId, Rate>,
): Money {
  let units = 0;
  for (const item of items) {
    units += convert(item, to, rates).money.units;
  }
  return { units, instrument: to };
}

/** A converted sum and the date of the oldest rate it used, for the tooltip next to it. */
export interface ConvertedTotal {
  readonly money: Money;
  /** Unix seconds of the oldest rate used, or null when every item was already in `to`. */
  readonly rateDate: number | null;
}

/** `sumConverted` that also reports the oldest rate date, so a converted total can name it (DESIGN.md, Principles). */
export function totalConverted(
  to: InstrumentId,
  items: Iterable<Money>,
  rates: ReadonlyMap<InstrumentId, Rate>,
): ConvertedTotal {
  let units = 0;
  let rateDate: number | null = null;
  for (const item of items) {
    const conversion = convert(item, to, rates);
    units += conversion.money.units;
    if (conversion.rateDate !== null) {
      rateDate = rateDate === null ? conversion.rateDate : Math.min(rateDate, conversion.rateDate);
    }
  }
  return { money: { units, instrument: to }, rateDate };
}

/** The mean of `items` in one instrument, rounded once to whole units; null when there are none. */
export function averageMoney(instrument: InstrumentId, items: ReadonlyArray<Money>): Money | null {
  if (items.length === 0) {
    return null;
  }
  return { units: Math.round(sumMoney(instrument, items).units / items.length), instrument };
}

/** The middle one of `items` by size, or the mean of the two in the middle; null when there are none. */
export function medianMoney(instrument: InstrumentId, items: ReadonlyArray<Money>): Money | null {
  const sorted = [...items].sort((a, b) => a.units - b.units);
  const middle = (sorted.length - 1) / 2;
  return averageMoney(instrument, sorted.slice(Math.floor(middle), Math.ceil(middle) + 1));
}

/** `part / whole` (0.25 for a quarter), or null when `whole` is zero. Both must be in one instrument. */
export function ratio(part: Money, whole: Money): number | null {
  if (part.instrument !== whole.instrument) {
    throw new CurrencyMismatchError(whole.instrument, part.instrument);
  }
  return whole.units === 0 ? null : part.units / whole.units;
}

/** The part of `units` that `part` is of `whole` (a split's share of an original-currency amount), rounded to whole units. */
export function shareOf(units: Units, part: Units, whole: Units): Units {
  if (whole === 0) {
    return 0;
  }
  return Math.round((units * part) / whole);
}

/** Relative change from `previous` to `current` (0.04 for 4% more), or null when `previous` is zero. */
export function change(current: Money, previous: Money): number | null {
  if (current.instrument !== previous.instrument) {
    throw new CurrencyMismatchError(previous.instrument, current.instrument);
  }
  return previous.units === 0 ? null : (current.units - previous.units) / Math.abs(previous.units);
}

// ---- amount input ----

const BIG_SCALE = BigInt(SCALE);

/** a / b rounded half away from zero, in integers. */
function divideRounded(a: bigint, b: bigint): bigint {
  const negative = a < 0n !== b < 0n;
  const absA = a < 0n ? -a : a;
  const absB = b < 0n ? -b : b;
  const q = (absA * 2n + absB) / (absB * 2n);
  return negative ? -q : q;
}

/**
 * The editor's amount field: a number as `parseAmount` reads it, or arithmetic on such numbers with + − × ÷ and
 * parentheses (`1200+350*2`, `25 000 + 6 240`, `(120+80)/2`). Products and quotients are exact integer arithmetic,
 * rounded once to 1/10000. No `eval`. Null for anything else: an empty input, a stray character, a division by zero,
 * or a result too large to keep exactly. The result may be zero or negative; the caller decides what is valid.
 */
export function evaluateAmount(input: string): Units | null {
  const tokens: Array<string | Units> = [];
  const source = input.replaceAll(/[×xX]/g, "*").replaceAll(/[÷:]/g, "/").replaceAll(/[−–]/g, "-");
  for (let i = 0; i < source.length;) {
    const char = source[i] ?? "";
    if (/\s/.test(char)) {
      i++;
      continue;
    }
    if ("+-*/()".includes(char)) {
      tokens.push(char);
      i++;
      continue;
    }
    // a number, with the grouping spaces and separators parseAmount understands
    const match = /^[\d.,][\d.,\s\u00a0\u202f'’]*/.exec(source.slice(i));
    if (!match) {
      return null;
    }
    const units = parseAmount(match[0]);
    if (units === null) {
      return null;
    }
    tokens.push(units);
    i += match[0].length;
  }
  if (tokens.length === 0) {
    return null;
  }

  let position = 0;
  const peek = () => tokens[position];
  // expression := term (('+' | '-') term)*; term := factor (('*' | '/') factor)*; factor := number | '(' expression ')'
  function expression(): bigint | null {
    let value = term();
    while (value !== null && (peek() === "+" || peek() === "-")) {
      const op = tokens[position++];
      const right = term();
      if (right === null) {
        return null;
      }
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }
  function term(): bigint | null {
    let value = factor();
    while (value !== null && (peek() === "*" || peek() === "/")) {
      const op = tokens[position++];
      const right = factor();
      if (right === null) {
        return null;
      }
      if (op === "*") {
        value = divideRounded(value * right, BIG_SCALE);
      } else if (right === 0n) {
        return null;
      } else {
        value = divideRounded(value * BIG_SCALE, right);
      }
    }
    return value;
  }
  function factor(): bigint | null {
    const token = tokens[position++];
    if (typeof token === "number") {
      return BigInt(token);
    }
    if (token !== "(") {
      return null;
    }
    const value = expression();
    if (tokens[position++] !== ")") {
      return null;
    }
    return value;
  }

  const result = expression();
  if (result === null || position !== tokens.length) {
    return null;
  }
  const units = Number(result);
  return Number.isSafeInteger(units) ? units : null;
}

// ---- formatting ----

/**
 * How an amount is written (the Currency format setting). 'auto' follows DESIGN.md: a space groups
 * thousands, the reader's language picks the decimal mark, and the currency trails. The others are
 * fixed whatever the language: `₸ 123'456.78`, `123.456,78 ₸`, `₸1,23,456.78` (Indian grouping),
 * `₸123,456.78`, `123 456,78 ₸`.
 */
export const CURRENCY_FORMATS = [
  "auto",
  "apostrophe",
  "dot-comma",
  "indian",
  "comma-point",
  "space-comma",
] as const;
export type CurrencyFormat = (typeof CURRENCY_FORMATS)[number];

interface FixedFormat {
  readonly group: string;
  readonly decimal: string;
  readonly indian: boolean;
  /** Where the currency goes, and the space between it and the number ('' for none). */
  readonly symbol: "before" | "after";
  readonly gap: string;
}

const FIXED_FORMATS: Record<Exclude<CurrencyFormat, "auto">, FixedFormat> = {
  apostrophe: { group: "'", decimal: ".", indian: false, symbol: "before", gap: "\u00a0" },
  "dot-comma": { group: ".", decimal: ",", indian: false, symbol: "after", gap: "\u00a0" },
  indian: { group: ",", decimal: ".", indian: true, symbol: "before", gap: "" },
  "comma-point": { group: ",", decimal: ".", indian: false, symbol: "before", gap: "" },
  "space-comma": { group: "\u00a0", decimal: ",", indian: false, symbol: "after", gap: "\u00a0" },
};

/** Whole digits in groups: threes, or for Indian grouping the last three and then twos. */
function groupDigits(digits: string, separator: string, indian: boolean): string {
  const last = digits.slice(-3);
  const head = digits.slice(0, -3);
  if (!head) {
    return last;
  }
  const size = indian ? 2 : 3;
  const groups: Array<string> = [];
  for (let end = head.length; end > 0; end -= size) {
    groups.unshift(head.slice(Math.max(0, end - size), end));
  }
  return [...groups, last].join(separator);
}

export interface FormatOptions {
  /** 'negative' (default): only negatives get U+2212. 'always': positives also get '+', as income does. */
  readonly sign?: "negative" | "always";
  /** The reader's Currency format setting; 'auto' when absent. */
  readonly format?: CurrencyFormat;
}

/** A formatted amount in pieces. Joined in order they read as one string. */
export interface MoneyParts {
  /** '', '+' or '−' (U+2212). */
  readonly sign: string;
  /** The currency and its space when a format puts it before the number, else ''. */
  readonly prefix: string;
  /** Whole part with grouping. */
  readonly integer: string;
  /** Decimal separator and minor digits, or '' for a whole amount. */
  readonly fraction: string;
  /** A no-break space and the currency symbol or code when it trails the number (DESIGN.md, Amounts), else ''. */
  readonly suffix: string;
}

const MINUS = "−";
/** DESIGN.md: a space groups thousands in every locale; no-break so an amount never wraps. */
const GROUP = "\u00a0";

const UNIT_LABELS = new Map(
  Object.entries({
    // ZenMoney counts micro-bitcoin. The rate side is in `#/lib/rates`.
    BTC: "µBTC",
    // Intl returns U+20C0, missing from Inter and some system fallback fonts.
    KGS: "KGS",
  }),
);

interface CurrencyFormatter {
  readonly format: Intl.NumberFormat;
  /** How many minor digits it shows. */
  readonly digits: number;
}

const formatters = new Map<string, CurrencyFormatter>();

/** A currency formatter, or a plain 2-decimal one for codes Intl rejects (USDT and other non-ISO instruments). */
function formatterFor(locale: string, code: string): CurrencyFormatter {
  const key = `${locale}|${code}`;
  const cached = formatters.get(key);
  if (cached) {
    return cached;
  }
  let format: Intl.NumberFormat;
  try {
    format = new Intl.NumberFormat(numberLocale(locale), {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
      signDisplay: "never",
    });
  } catch {
    format = new Intl.NumberFormat(numberLocale(locale), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      signDisplay: "never",
    });
  }
  const made = { format, digits: format.resolvedOptions().maximumFractionDigits ?? 2 };
  formatters.set(key, made);
  return made;
}

/** Rounds half away from zero to `digits` decimals in integer arithmetic. */
export function roundUnits(units: Units, digits: number): Units {
  const step = 10 ** Math.max(0, 4 - digits);
  return Math.sign(units) * Math.round(Math.abs(units) / step) * step;
}

/**
 * Locale-aware parts of an amount. `locale` comes from the i18n layer; there is no global locale. The locale decides
 * the decimal mark and the number of minor digits; the layout is the design's in every locale: a no-break space
 * groups thousands and the currency trails the number (`31 240.00 ₸`, `61,40 USDT`). Negative amounts get U+2212.
 */
export function formatMoneyParts(
  value: Money,
  currency: CurrencyInfo,
  locale: string,
  options: FormatOptions = {},
): MoneyParts {
  const { format, digits } = formatterFor(locale, currency.shortTitle);
  const rounded = roundUnits(value.units, digits);
  // a whole amount shows no minor units at all: `37 300 ₸`, `0 ₸` (DESIGN.md, Amounts)
  const hideMinor = rounded % SCALE === 0;
  // rounded to the shown digits in integers first, so the float handed to Intl is the nearest to that decimal
  const parts = format.formatToParts(Math.abs(rounded) / SCALE);

  let integer = "";
  let fraction = "";
  // Intl's symbol where it knows the currency, else the instrument's own code
  let symbol = currency.shortTitle;
  for (const part of parts) {
    switch (part.type) {
      case "integer":
        integer += part.value;
        break;
      case "group":
        integer += GROUP;
        break;
      case "decimal":
      case "fraction":
        if (!hideMinor) {
          fraction += part.value;
        }
        break;
      case "currency":
        symbol = part.value;
        break;
      default:
      // literal spacing around the symbol: the layout is fixed below
    }
  }
  symbol = UNIT_LABELS.get(currency.shortTitle) ?? symbol;
  const sign = rounded < 0 ? MINUS : rounded > 0 && options.sign === "always" ? "+" : "";
  const fixed = options.format && options.format !== "auto" ? FIXED_FORMATS[options.format] : null;
  if (!fixed) {
    return { sign, prefix: "", integer, fraction, suffix: `${GROUP}${symbol}` };
  }
  // the same digits, regrouped and with the format's own marks; a code (USDT) keeps a space from
  // the digits even where a sign (₸) sits right against them
  const gap = fixed.gap || (/\p{L}{2,}/u.test(symbol) ? GROUP : "");
  return {
    sign,
    prefix: fixed.symbol === "before" ? `${symbol}${gap}` : "",
    integer: groupDigits(integer.replaceAll(/\D/g, ""), fixed.group, fixed.indian),
    fraction: fraction ? `${fixed.decimal}${fraction.replaceAll(/\D/g, "")}` : "",
    suffix: fixed.symbol === "after" ? `${gap}${symbol}` : "",
  };
}

/** The same as `formatMoneyParts`, joined. */
export function formatMoney(
  value: Money,
  currency: CurrencyInfo,
  locale: string,
  options: FormatOptions = {},
): string {
  const p = formatMoneyParts(value, currency, locale, options);
  return `${p.sign}${p.prefix}${p.integer}${p.fraction}${p.suffix}`;
}

// ---- classification ----

/** Income and expense touch one account; transfers and debts move money between two. A transfer is never income or expense. */
export type TransactionKind = "income" | "expense" | "transfer" | "debt";

/** The two legs every transaction and planned operation has. */
export interface Legs {
  readonly incomeAccount: string | null;
  readonly outcomeAccount: string | null;
  readonly income: number;
  readonly outcome: number;
  readonly incomeInstrument: InstrumentId;
  readonly outcomeInstrument: InstrumentId;
}

/**
 * By shape: one account on both legs = income or expense; two accounts = transfer, or debt when one side is the
 * user's `debt` account (lending, borrowing and repaying are not income or expenses either).
 */
export function transactionKind(
  t: Legs,
  accounts: ReadonlyMap<string, { readonly type: string }>,
): TransactionKind {
  if (t.incomeAccount === t.outcomeAccount) {
    return t.income > t.outcome ? "income" : "expense";
  }
  const isDebt = (id: string | null) => id !== null && accounts.get(id)?.type === "debt";
  return isDebt(t.incomeAccount) || isDebt(t.outcomeAccount) ? "debt" : "transfer";
}

/** Both legs as Money. A cross-currency transfer shows both: `27 750 ₸ → 61,40 USDT`. */
export function transactionLegs(t: Legs) {
  return {
    outcome: money(t.outcome, t.outcomeInstrument),
    income: money(t.income, t.incomeInstrument),
  };
}
