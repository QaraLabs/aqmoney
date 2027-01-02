// A fixed-point decimal with four fractional digits, as ZenMoney rounds amounts. A Money is a
// bigint counting 1/10000 of a unit, so sums are exact. Every amount the server reads, adds or
// writes goes through this module.
import * as Option from "effect/Option";

export type Money = bigint;

/** Units in one: amounts are counted in 1/10000. */
const scale = 10_000n;

// The signed 64-bit range. The limit is ours (ZenMoney's is not recorded); it keeps every stored
// amount readable again, whatever was added to it.
const max = 9_223_372_036_854_775_807n;

const inRange = (m: Money): boolean => m <= max && m >= -max - 1n;

/**
 * Reads a JSON number's source text exactly and rounds it to four places, half away from zero
 * (probe 237). None for text that is not a number or is out of range.
 */
export const parse = (input: string): Option.Option<Money> => {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(input.trim());
  if (match === null) {
    return Option.none();
  }
  const [, sign = "", whole = "", fraction = "", exponent = "0"] = match;
  if (whole === "" && fraction === "") {
    return Option.none();
  }
  const exp = Number(exponent);
  if (exp > 40 || exp < -40) {
    return Option.none();
  }
  // value = digits * 10^(exp - fraction.length); the count is value * 10^4.
  let digits = (whole + fraction).replace(/^0+/, "");
  const shift = exp - fraction.length + 4;
  let roundUp = false;
  if (shift < 0) {
    const cut = digits.length + shift;
    if (cut < 0) {
      return Option.some(0n);
    }
    roundUp = digits.charAt(cut) >= "5";
    digits = digits.slice(0, cut);
  } else {
    digits += "0".repeat(shift);
  }
  if (digits.length > 19) {
    return Option.none();
  }
  const count = BigInt(digits === "" ? "0" : digits) + (roundUp ? 1n : 0n);
  if (!inRange(count)) {
    return Option.none();
  }
  return Option.some(sign === "-" ? -count : count);
};

/** Prints like JavaScript prints a number: no trailing zeros, no exponent. */
export const format = (m: Money): string => {
  const count = m < 0n ? -m : m;
  const fraction = count % scale;
  const text =
    (count / scale).toString() +
    (fraction === 0n ? "" : `.${(fraction + scale).toString().slice(1).replace(/0+$/, "")}`);
  return m < 0n ? `-${text}` : text;
};

export const abs = (m: Money): Money => (m < 0n ? -m : m);

/** The exact sum; None when it leaves the range. */
export const sum = (amounts: Iterable<Money>): Option.Option<Money> => {
  let total = 0n;
  for (const amount of amounts) {
    total += amount;
  }
  return inRange(total) ? Option.some(total) : Option.none();
};

/**
 * An amount moved to another currency: `from` and `to` are the prices of one unit of each in the
 * same third currency. Rates are floats, so the product is one, rounded once to four places,
 * half away from zero. None when a rate is not a positive number or the result leaves the range.
 */
export const convert = (m: Money, from: number, to: number): Option.Option<Money> => {
  if (!(from > 0) || !(to > 0)) {
    return Option.none();
  }
  const count = (Number(m) * from) / to;
  if (!Number.isFinite(count)) {
    return Option.none();
  }
  const rounded = BigInt(count < 0 ? -Math.round(-count) : Math.round(count));
  return inRange(rounded) ? Option.some(rounded) : Option.none();
};
