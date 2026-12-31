// Intl formatters for the UI language. Chrome ships no Kazakh data: months come out as "M12",
// numbers as in English and currency names in English. There Kazakh is written here instead, as
// CLDR has it (intl.test.ts compares the two where Intl does have the data).

let knowsKazakh: boolean | undefined;

export const missingKazakh = (locale: string) =>
  locale === "kk" && !(knowsKazakh ??= new Intl.NumberFormat("kk").format(1.5) === "1,5");

/** The locale numbers are written in. Kazakh writes them as Russian does. */
export const numberLocale = (locale: string) => (missingKazakh(locale) ? "ru" : locale);

type DateFormat = Pick<Intl.DateTimeFormat, "format" | "formatRange">;

const dateFormats = new Map<string, DateFormat>();
const numberFormats = new Map<string, Intl.NumberFormat>();

/** The formatter under `key`, made the first time: making one costs a phone more than all it then formats. */
function made<T>(formats: Map<string, T>, key: string, make: () => T): T {
  const known = formats.get(key);
  if (known) {
    return known;
  }
  const format = make();
  formats.set(key, format);
  return format;
}

/** A date formatter. English dates read day first, as the British write them. */
export const dateFormat = (locale: string, options: Intl.DateTimeFormatOptions): DateFormat =>
  // a formatter keeps the time zone it was made in, and a traveller's phone moves to another
  made(dateFormats, `${locale}|${new Date().getTimezoneOffset()}|${JSON.stringify(options)}`, () =>
    missingKazakh(locale)
      ? kazakhDateFormat(options)
      : new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, options),
  );

/** A number formatter, as `dateFormat` is one for dates. */
export const numberFormat = (locale: string, options: Intl.NumberFormatOptions) =>
  made(
    numberFormats,
    `${locale}|${JSON.stringify(options)}`,
    () => new Intl.NumberFormat(numberLocale(locale), options),
  );

const MONTHS = "қаңтар ақпан наурыз сәуір мамыр маусым шілде тамыз қыркүйек қазан қараша желтоқсан";
const SHORT_MONTHS = "қаң. ақп. нау. сәу. мам. мау. шіл. там. қыр. қаз. қар. жел.";
const WEEKDAYS = "жексенбі дүйсенбі сейсенбі сәрсенбі бейсенбі жұма сенбі";

/** The options the app formats with: not every combination Intl takes. */
export function kazakhDateFormat(options: Intl.DateTimeFormatOptions): DateFormat {
  const { dateStyle, timeStyle, timeZone } = options;
  const has = {
    year: options.year !== undefined || dateStyle !== undefined,
    day: options.day !== undefined || dateStyle !== undefined,
    weekday: options.weekday !== undefined || dateStyle === "full",
  };
  const month = dateStyle === undefined ? options.month : "long";

  const parts = (value: Date | number) => {
    const date = new Date(value);
    const utc = timeZone === "UTC";
    return {
      year: utc ? date.getUTCFullYear() : date.getFullYear(),
      month: utc ? date.getUTCMonth() : date.getMonth(),
      day: utc ? date.getUTCDate() : date.getDate(),
      weekday: utc ? date.getUTCDay() : date.getDay(),
      time: [
        utc ? date.getUTCHours() : date.getHours(),
        utc ? date.getUTCMinutes() : date.getMinutes(),
      ]
        .map((n) => String(n).padStart(2, "0"))
        .join(":"),
    };
  };
  type Parts = ReturnType<typeof parts>;

  const monthName = (p: Parts) =>
    (month === "short" ? SHORT_MONTHS : MONTHS).split(" ")[p.month] ?? "";
  const weekdayName = (p: Parts) => WEEKDAYS.split(" ")[p.weekday] ?? "";
  const dayMonth = (p: Parts) => (has.day ? `${p.day} ${monthName(p)}` : monthName(p));
  const yearText = (p: Parts) =>
    options.year === "2-digit" ? String(p.year % 100).padStart(2, "0") : String(p.year);
  const withYear = (p: Parts, text: string) => (has.year ? `${yearText(p)} ж. ${text}` : text);

  const format = (value: Date | number = Date.now()) => {
    const p = parts(value);
    if (month === undefined) {
      return timeStyle === undefined ? weekdayName(p) : p.time;
    }
    let text = withYear(p, dayMonth(p));
    // a month standing alone is capitalised
    if (!has.day && !has.year && month === "long") {
      text = text.charAt(0).toLocaleUpperCase("kk") + text.slice(1);
    }
    if (has.weekday) {
      text += `, ${weekdayName(p)}`;
    }
    return timeStyle === undefined ? text : `${text}, ${p.time}`;
  };

  return {
    format,
    formatRange(from: Date | number | bigint, to: Date | number | bigint) {
      const [a, b] = [parts(Number(from)), parts(Number(to))];
      const first = format(Number(from));
      if (first === format(Number(to))) {
        return first;
      }
      if (!has.day && !has.year) {
        return `${monthName(a)} - ${monthName(b)}`;
      }
      if (a.year !== b.year) {
        return `${a.year} ж. ${dayMonth(a)} – ${b.year} ж. ${dayMonth(b)}`;
      }
      if (a.month === b.month) {
        return withYear(a, `${a.day}–${b.day} ${monthName(a)}`);
      }
      return withYear(a, `${dayMonth(a)} – ${dayMonth(b)}`);
    },
  };
}

type RelativeFormat = Pick<Intl.RelativeTimeFormat, "format">;

/** "3 minutes ago", "yesterday". */
export function relativeFormat(locale: string): RelativeFormat {
  if (missingKazakh(locale)) {
    return kazakhRelativeFormat;
  }
  return new Intl.RelativeTimeFormat(locale === "en" ? "en-GB" : locale, { numeric: "auto" });
}

const UNITS: Partial<Record<Intl.RelativeTimeFormatUnit, [past: string, future: string]>> = {
  second: ["секунд", "секундтан"],
  minute: ["минут", "минуттан"],
  hour: ["сағат", "сағаттан"],
  day: ["күн", "күннен"],
};
const DAYS = new Map([
  [-2, "алдыңгүні"],
  [-1, "кеше"],
  [0, "бүгін"],
  [1, "ертең"],
  [2, "бүрсігүні"],
]);

export const kazakhRelativeFormat: RelativeFormat = {
  format(value, unit) {
    const named =
      unit === "day" ? DAYS.get(value) : unit === "second" && value === 0 ? "қазір" : null;
    if (named) {
      return named;
    }
    const [past, future] = UNITS[unit] ?? [unit, unit];
    return value < 0 ? `${-value} ${past} бұрын` : `${value} ${future} кейін`;
  },
};
