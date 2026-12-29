// JSON as the diff protocol needs it: a number keeps its source text. An amount is then read
// exactly, a bank id that is a number is written back as it was sent, and an error message can
// quote a value the way the client wrote it.
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";
import * as SchemaTransformation from "effect/SchemaTransformation";

import * as Money from "../money/Money.ts";

/** A JSON number as it is written. */
export class Num {
  readonly source: string;
  constructor(source: string) {
    this.source = source;
  }
  /** JSON.stringify writes the source text back. */
  toJSON() {
    return JSON.rawJSON(this.source);
  }
}

/** Any JSON number is a `Num` once parsed (`parse`). */
// oxlint-disable-next-line @nkzw/no-instanceof -- the one place that tells our own class apart
export const isNum = (value: unknown): value is Num => value instanceof Num;

/**
 * A JSON object of a parsed text. Its values are unknown on purpose: a client's object keeps the
 * properties we do not know, and each reader checks the ones it takes.
 */
// oxlint-disable-next-line quality/no-unsafe-dictionary-type -- see above; the one open dictionary
export type Members = { readonly [key: string]: unknown };

export const isMembers = (value: unknown): value is Members =>
  typeof value === "object" && value !== null && !Array.isArray(value) && !isNum(value);

/** JSON.parse with every number as a `Num`; a lone surrogate reads as U+FFFD. Throws on bad JSON. */
// oxlint-disable-next-line quality/no-unknown-returns -- the boundary itself: callers decode or check
export const parse = (text: string): unknown =>
  JSON.parse(text, (_key, value: unknown, context) => {
    if (typeof value === "number") {
      return new Num(context.source ?? String(value));
    }
    return typeof value === "string" ? value.toWellFormed() : value;
  });

export const stringify = (value: unknown): string => JSON.stringify(value);

/**
 * A value the way a JavaScript template literal prints it inside ZenMoney's messages ("undefined"
 * when absent, probes 159-162), a number as it was sent. null prints as "" and an object or array
 * as its JSON: neither is recorded.
 */
export const label = (value: unknown): string => {
  if (value === undefined) {
    return "undefined";
  }
  if (value === null) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  return isNum(value) ? value.source : stringify(value);
};

/** The integer a number's source text writes without a fraction or exponent, in the 64-bit range. */
export const integer = (value: unknown): number | undefined => {
  if (!isNum(value) || !/^-?\d+$/.test(value.source)) {
    return undefined;
  }
  const n = BigInt(value.source);
  return n > 9_223_372_036_854_775_807n || n < -9_223_372_036_854_775_808n ? undefined : Number(n);
};

/** The float a number holds; undefined for anything else or a number out of range. */
export const float = (value: unknown): number | undefined => {
  if (!isNum(value)) {
    return undefined;
  }
  const n = Number(value.source);
  return Number.isFinite(n) ? n : undefined;
};

const NumFromSelf = Schema.instanceOf(Num);

// The issue names what was expected, not the value: values are amounts.
const invalid = (expected: string) => Effect.fail(new SchemaIssue.InvalidValue({ expected }));

/** An integer (an id, a unix time). */
export const Int = NumFromSelf.pipe(
  Schema.decodeTo(
    Schema.Number,
    SchemaTransformation.transformEffect({
      decode: (num) => {
        const n = integer(num);
        return n === undefined ? invalid("an integer") : Effect.succeed(n);
      },
      encode: (n) => Effect.succeed(new Num(String(n))),
    }),
  ),
);

export const Float = NumFromSelf.pipe(
  Schema.decodeTo(
    Schema.Number,
    SchemaTransformation.transformEffect({
      decode: (num) => {
        const n = float(num);
        return n === undefined ? invalid("a finite number") : Effect.succeed(n);
      },
      encode: (n) => Effect.succeed(new Num(String(n))),
    }),
  ),
);

/** An amount, read exactly and written without trailing zeros. */
export const Amount = NumFromSelf.pipe(
  Schema.decodeTo(
    Schema.BigInt,
    SchemaTransformation.transformEffect({
      decode: (num) =>
        Option.match(Money.parse(num.source), {
          onNone: () => invalid("an amount"),
          onSome: (amount) => Effect.succeed(amount),
        }),
      encode: (amount) => Effect.succeed(new Num(Money.format(amount))),
    }),
  ),
);

/** A string or number kept as it was sent (a bank's id of an operation). */
export const Verbatim = Schema.Union([Schema.String, NumFromSelf]);

// Lists whose null items read as "" and 0. Inferred: what ZenMoney does with them is not recorded.

export const Strings = Schema.Array(Schema.NullOr(Schema.String)).pipe(
  Schema.decodeTo(
    Schema.Array(Schema.String),
    SchemaTransformation.transform<ReadonlyArray<string>, ReadonlyArray<string | null>>({
      decode: (items) => items.map((item) => item ?? ""),
      encode: (items) => items,
    }),
  ),
);

export const Floats = Schema.Array(Schema.NullOr(Float)).pipe(
  Schema.decodeTo(
    Schema.Array(Schema.Number),
    SchemaTransformation.transform<ReadonlyArray<number>, ReadonlyArray<number | null>>({
      decode: (items) => items.map((item) => item ?? 0),
      encode: (items) => items,
    }),
  ),
);
