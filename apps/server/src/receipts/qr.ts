// Recognises the text of a fiscal receipt's QR code. Receipts are fetched by ZenPlugins' receipt
// fetchers; this only tells a receipt's code from anything else when there are no fetchers.
import * as Option from "effect/Option";

import * as Money from "../money/Money.ts";

/**
 * Kazakhstan's fiscal data operators, by host suffix. A guess: the list is from public receipt
 * links and not verified, and a host that is not in it is not recognised.
 */
const kzHosts = ["ofd1.kz", "oofd.kz", "wofd.kz", "kofd.kz", "ofd.kz", "tax.gov.kz", "kgd.gov.kz"];

/** YYYYMMDDTHHMM[SS] with a real date and time. */
const isTime = (text: string): boolean => {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?$/.exec(text);
  if (match === null) {
    return false;
  }
  const [year, month, day, hour, minute, second] = match.slice(1).map((part) => Number(part ?? 0));
  if (year === undefined || month === undefined || day === undefined) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCFullYear(year); // years below 100 are not 1900 + year
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    (hour ?? 0) < 24 &&
    (minute ?? 0) < 60 &&
    (second ?? 0) < 60
  );
};

/** Russia's format: `t=YYYYMMDDTHHMM[SS]&s=SUM&fn=..&i=..&fp=..`. */
const isRussian = (code: string): boolean => {
  if (code.includes(";")) {
    return false;
  }
  const query = new URLSearchParams(code);
  const value = (name: string) => query.get(name) ?? "";
  return (
    ["fn", "i", "fp"].every((name) => value(name) !== "") &&
    isTime(value("t")) &&
    Option.isSome(Money.parse(value("s").replaceAll(",", ".")))
  );
};

/**
 * Kazakhstan's: a link to an operator with the ticket (`i`) and the till's registration (`f`).
 * A guess that the two mean the same for every operator.
 */
const isKazakh = (url: URL): boolean => {
  const host = url.hostname.toLowerCase();
  return (
    kzHosts.some((known) => host === known || host.endsWith(`.${known}`)) &&
    (url.searchParams.get("i") ?? "") !== "" &&
    (url.searchParams.get("f") ?? "") !== ""
  );
};

/** Whether the text is a receipt's QR code of Russia or Kazakhstan. */
export const isReceiptCode = (text: string): boolean => {
  const code = text.trim();
  const url = URL.canParse(code) ? new URL(code) : undefined;
  return url !== undefined && (url.protocol === "http:" || url.protocol === "https:")
    ? isKazakh(url)
    : isRussian(code);
};
