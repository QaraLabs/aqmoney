// What Hermes leaves out of Intl and packages/core formats with.

type RangePart = { type: string; value: string };

const joined = (parts: Array<RangePart>) => parts.map(({ value }) => value).join("");
const same = (a?: RangePart, b?: RangePart) => a?.type === b?.type && a?.value === b?.value;

/** Two formatted dates as one range: what both ends share is written once. */
export function rangeText(from: Array<RangePart>, to: Array<RangePart>): string {
  if (joined(from) === joined(to)) {
    return joined(from);
  }
  const year = (parts: Array<RangePart>) => parts.find(({ type }) => type === "year");
  if (!same(year(from), year(to))) {
    return `${joined(from)} – ${joined(to)}`;
  }
  let tail = 0;
  while (same(from.at(-1 - tail), to.at(-1 - tail))) {
    tail += 1;
  }
  // Kazakh writes the year first
  let head = 0;
  if (from[0]?.type === "year") {
    while (same(from[head], to[head])) {
      head += 1;
    }
  }
  const first = from.slice(head, from.length - tail);
  const last = to.slice(head, to.length - tail);
  const dash = first.length === 1 && first[0]?.type === "day" ? "–" : " – ";
  return [
    joined(from.slice(0, head)),
    joined(first),
    dash,
    joined(last),
    joined(to.slice(to.length - tail)),
  ].join("");
}

const ENGLISH = ["K", "M", "B"];
const COMPACT = new Map([
  ["en", ENGLISH],
  ["ru", ["\u00a0тыс.", "\u00a0млн", "\u00a0млрд"]],
  ["kk", ["\u00a0мың", "\u00a0млн", "\u00a0млрд"]],
]);

/** `notation: "compact"`: the figure to write, and the unit after it. */
export function compactParts(value: number, locale: string, digits: number) {
  let step = 0;
  let figure = value;
  while (step < 3 && Math.abs(Number(figure.toPrecision(digits))) >= 1000) {
    figure /= 1000;
    step += 1;
  }
  const units = COMPACT.get(locale.split("-")[0] ?? "") ?? ENGLISH;
  return { figure, unit: step === 0 ? "" : (units[step - 1] ?? "") };
}

/** The signs CLDR writes beside an amount (`currencyDisplay: "narrowSymbol"`), as code and sign. */
const SIGNS = new Map(
  (
    "AFN ؋, AMD ֏, AOA Kz, ARS $, AUD $, AZN ₼, BAM KM, BBD $, BDT ৳, BMD $, BND $, BOB Bs, " +
    "BRL R$, BSD $, BWP P, BZD $, CAD $, CLP $, CNY ¥, COP $, CRC ₡, CUC $, CUP $, CZK Kč, " +
    "DKK kr, DOP $, EGP E£, EUR €, FJD $, FKP £, GBP £, GEL ₾, GHS GH₵, GIP £, GNF FG, GTQ Q, " +
    "GYD $, HKD $, HNL L, HRK kn, HUF Ft, IDR Rp, ILS ₪, INR ₹, ISK kr, JMD $, JPY ¥, KGS ⃀, " +
    "KHR ៛, KMF CF, KPW ₩, KRW ₩, KYD $, KZT ₸, LAK ₭, LBP L£, LKR Rs, LRD $, MGA Ar, MMK K, " +
    "MNT ₮, MUR Rs, MXN $, MYR RM, NAD $, NGN ₦, NIO C$, NOK kr, NPR Rs, NZD $, PHP ₱, PKR Rs, " +
    "PLN zł, PYG ₲, RON lei, RUB ₽, RWF RF, SBD $, SEK kr, SGD $, SHP £, SRD $, SSP £, STN Db, " +
    "SYP £, THB ฿, TOP T$, TRY ₺, TTD $, TWD $, UAH ₴, USD $, UYU $, VND ₫, XAF FCFA, XCD $, " +
    "XCG Cg., XOF F CFA, XPF CFPF, ZAR R, ZMW ZK"
  )
    .split(", ")
    .map((entry) => [entry.slice(0, 3), entry.slice(4)] as const),
);

const NO_MINOR =
  "AFN ALL BIF CLP COP DJF GNF HUF IDR IQD IRR ISK JPY KMF KPW KRW LAK LBP MGA MMK PKR PYG RWF SLL SOS SYP UGX VND VUV XAF XOF XPF YER";
const THREE_MINOR = "BHD JOD KWD LYD OMR TND";

const minorDigits = (code: string) =>
  NO_MINOR.includes(code) ? 0 : THREE_MINOR.includes(code) ? 3 : 2;

const { NumberFormat } = Intl;

/** A written number cut into parts; `decimal` is the locale's mark. */
export function numberParts(text: string, decimal: string): Array<Intl.NumberFormatPart> {
  let whole = true;
  return (text.match(/\d+|[^\d]/g) ?? []).map((value): Intl.NumberFormatPart => {
    if (/\d/.test(value)) {
      return { type: whole ? "integer" : "fraction", value };
    }
    if (value === decimal) {
      whole = false;
      return { type: "decimal", value };
    }
    if (value === "-" || value === "\u2212") {
      return { type: "minusSign", value };
    }
    return { type: value === "%" ? "percentSign" : "group", value };
  });
}

/** Intl.NumberFormat with parts, short currency signs and compact figures. */
class PhoneNumberFormat {
  readonly #locale: string;
  readonly #options: Intl.NumberFormatOptions;
  readonly #currency: string | undefined;
  readonly #native: Intl.NumberFormat;
  readonly #decimal: string;

  constructor(locale = "en", options: Intl.NumberFormatOptions = {}) {
    const { style, currency, currencyDisplay: _sign, notation: _notation, ...rest } = options;
    this.#locale = locale;
    this.#options = options;
    if (style === "currency") {
      if (!currency || !/^[a-z]{3}$/i.test(currency)) {
        throw new RangeError(`Invalid currency code: ${currency}`);
      }
      this.#currency = currency.toUpperCase();
      const digits = minorDigits(this.#currency);
      this.#native = new NumberFormat(locale, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
        ...rest,
      });
    } else {
      this.#native = new NumberFormat(locale, { ...rest, ...(style && { style }) });
    }
    this.#decimal = new NumberFormat(locale).format(1.5).charAt(1);
  }

  format(value: number) {
    if (this.#options.notation === "compact") {
      const digits = this.#options.maximumSignificantDigits ?? 3;
      const { figure, unit } = compactParts(value, this.#locale, digits);
      return this.#native.format(figure) + unit;
    }
    const text = this.#native.format(value);
    return this.#currency ? `${text}\u00a0${this.#sign()}` : text;
  }

  formatToParts(value: number): Array<Intl.NumberFormatPart> {
    const parts = numberParts(this.#native.format(value), this.#decimal);
    return this.#currency
      ? [...parts, { type: "literal", value: "\u00a0" }, { type: "currency", value: this.#sign() }]
      : parts;
  }

  resolvedOptions() {
    return this.#native.resolvedOptions();
  }

  #sign() {
    const code = this.#currency ?? "";
    return SIGNS.get(code) ?? code;
  }
}

export function installIntl() {
  Object.defineProperty(Intl.DateTimeFormat.prototype, "formatRange", {
    configurable: true,
    writable: true,
    value(this: Intl.DateTimeFormat, from: Date, to: Date) {
      return rangeText(this.formatToParts(from), this.formatToParts(to));
    },
  });

  Object.defineProperty(Intl, "NumberFormat", { configurable: true, value: PhoneNumberFormat });
}
