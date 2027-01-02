// What the two exchange-rate sources publish, read into one shape: the price of one unit of a
// currency in RUB, as exact decimal text, by upper-case ISO 4217 code.
import * as Json from "@aqmoney/engine/json/Json.ts";

/** The Bank of Russia's daily rates in English, for a UTC day (YYYY-MM-DD). */
export const bankOfRussiaUrl = (date: string): string => {
  const [year, month, day] = date.split("-");
  return `https://www.cbr.ru/scripts/XML_daily_eng.asp?date_req=${day}/${month}/${year}`;
};

/**
 * The CC0 currency API by fawazahmed0, which has the currencies the Bank of Russia leaves out.
 * `latest`, because the dated file of the current day may not be published yet.
 */
export const currencyApiUrl =
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/rub.json";

/** An exact decimal: numerator over a positive denominator. */
interface Ratio {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

/** Reads a decimal with a point or a comma, exactly. */
const parseDecimal = (text: string): Ratio | undefined => {
  const match = /^([+-])?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(
    text.trim().replaceAll(",", "."),
  );
  if (match === null) {
    return undefined;
  }
  const whole = match[2] ?? "";
  const fraction = match[3] ?? "";
  if (whole === "" && fraction === "") {
    return undefined;
  }
  const exponent = match[4] === undefined ? 0 : Number(match[4]);
  if (Math.abs(exponent) > 10_000) {
    return undefined;
  }
  let numerator = BigInt(whole + fraction);
  let denominator = 10n ** BigInt(fraction.length);
  if (exponent > 0) {
    numerator *= 10n ** BigInt(exponent);
  } else {
    denominator *= 10n ** BigInt(-exponent);
  }
  return { numerator: match[1] === "-" ? -numerator : numerator, denominator };
};

/**
 * A positive ratio with twelve decimal places (halves up), trailing zeros trimmed; undefined when
 * it rounds to zero.
 */
const formatRatio = ({ numerator, denominator }: Ratio): string | undefined => {
  const scale = 10n ** 12n;
  const scaled = (2n * numerator * scale + denominator) / (2n * denominator);
  if (scaled <= 0n) {
    return undefined;
  }
  const text = `${scaled / scale}.${(scaled % scale).toString().padStart(12, "0")}`;
  return text.replace(/0+$/, "").replace(/\.$/, "");
};

/** The text of the first `name` element inside an XML fragment; "" when there is none. */
const element = (fragment: string, name: string): string =>
  new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(fragment)?.[1] ?? "";

/**
 * Reads the Bank of Russia's feed: `Value` rubles (comma decimal) for `Nominal` units of
 * `CharCode`. Undefined when it holds no rate. Assumed, not checked against the feed's
 * declaration: the English feed is plain ASCII although it declares windows-1251, and the three
 * elements read here hold no XML entities.
 */
export const parseBankOfRussia = (body: string): ReadonlyMap<string, string> | undefined => {
  const rates = new Map<string, string>();
  for (const [, valute = ""] of body.matchAll(/<Valute(?:\s[^>]*)?>([\s\S]*?)<\/Valute>/g)) {
    const value = parseDecimal(element(valute, "Value"));
    const nominal = parseDecimal(element(valute, "Nominal"));
    if (value === undefined || nominal === undefined) {
      continue;
    }
    if (value.numerator <= 0n || nominal.numerator <= 0n) {
      continue;
    }
    const rate = formatRatio({
      numerator: value.numerator * nominal.denominator,
      denominator: value.denominator * nominal.numerator,
    });
    const code = element(valute, "CharCode").trim().toUpperCase();
    if (rate !== undefined && code !== "") {
      rates.set(code, rate);
    }
  }
  return rates.size === 0 ? undefined : rates;
};

/**
 * Reads the currency API's `{"rub": {"usd": 0.0125, ...}}`: units of each currency for one ruble,
 * so the rate is the inverse. Undefined when it is not that document or holds no rate.
 */
export const parseCurrencyApi = (body: string): ReadonlyMap<string, string> | undefined => {
  let document: unknown;
  try {
    document = Json.parse(body);
  } catch {
    return undefined;
  }
  if (!Json.isMembers(document) || !Json.isMembers(document["rub"])) {
    return undefined;
  }
  const rates = new Map<string, string>();
  for (const [code, value] of Object.entries(document["rub"])) {
    if (!Json.isNum(value)) {
      continue;
    }
    const perRuble = parseDecimal(value.source);
    if (perRuble === undefined || perRuble.numerator <= 0n) {
      continue;
    }
    const rate = formatRatio({ numerator: perRuble.denominator, denominator: perRuble.numerator });
    if (rate !== undefined) {
      rates.set(code.toUpperCase(), rate);
    }
  }
  return rates.size === 0 ? undefined : rates;
};
