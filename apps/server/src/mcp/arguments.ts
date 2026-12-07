// What the tools share for reading their arguments: the failure a tool answers with, decoding,
// dates, amounts and pages.
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import * as Money from "../money/Money.ts";
import { isCalendarDate } from "../sync/validation.ts";

/**
 * A call the tool refuses. The message is the answer the model reads to correct itself: it names
 * the argument and, where it helps, the id the caller sent. It is never a log line.
 */
export class ToolError extends Schema.TaggedError<ToolError>()("ToolError", {
  message: Schema.String,
}) {}

export const fail = (message: string): ToolError => new ToolError({ message });

/** A property that may be left out. */
export const optional = Schema.optionalKey;
/** A property that may be left out, or null with the same meaning: some clients send every key. */
export const absent = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(Schema.NullOr(schema));
export const nullable = Schema.NullOr;
export const Text = Schema.String;
export const Flag = Schema.Boolean;
export const Texts = Schema.Array(Schema.String);
/** An amount as it arrives: a JSON number, or its decimal text. */
export const RawAmount = Schema.Union([Schema.Number, Schema.String]);
export type RawAmount = typeof RawAmount.Type;
export const NoArguments = Schema.Record(Schema.String, Schema.Never);

/** An object being edited before it is written. */
export type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Reads a tool's arguments; a property the schema does not know is refused. */
export const decode = <T, E>(schema: Schema.Codec<T, E>) => {
  const decodeUnknown = Schema.decodeUnknownEffect(schema);
  return (args: unknown): Effect.Effect<T, ToolError> =>
    decodeUnknown(args, { onExcessProperty: "error" }).pipe(
      // The issue names the path and what was expected, not the value.
      Effect.mapError((error) => fail(`invalid arguments: ${error.message.replace(/\s+/g, " ")}`)),
    );
};

/** The exact sum. One out of range is a defect: nothing stored adds up to it. */
export const add = (...amounts: ReadonlyArray<Money.Money>): Money.Money =>
  Option.getOrThrow(Money.sum(amounts));

// ---- dates ----

const millisPerDay = 86400000;

/** Days since 1970-01-01 of a valid YYYY-MM-DD. */
export const dayNumber = (date: string): number => {
  const time = new Date(0);
  time.setUTCFullYear(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8)),
  );
  return time.getTime() / millisPerDay;
};

export const dateOfDay = (day: number): string =>
  new Date(day * millisPerDay).toISOString().slice(0, 10);

export const addDays = (date: string, days: number): string => dateOfDay(dayNumber(date) + days);

/**
 * The date in a month that keeps `day`, clamped to the month's length: the 31st of February is
 * its last day. `month` counts from 1 and may run past either end of the year.
 */
export const dayOfMonth = (year: number, month: number, day: number): string => {
  const index = year * 12 + month - 1;
  const [y, m] = [Math.floor(index / 12), ((index % 12) + 12) % 12];
  const last = new Date(0);
  last.setUTCFullYear(y, m + 1, 0);
  const time = new Date(0);
  time.setUTCFullYear(y, m, Math.min(Math.max(day, 1), last.getUTCDate()));
  return time.toISOString().slice(0, 10);
};

/** A date argument, as it was sent. */
export const date = (field: string, value: string): Effect.Effect<string, ToolError> =>
  !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ? Effect.fail(fail(`${field}: must be a date YYYY-MM-DD`))
    : isCalendarDate(value)
      ? Effect.succeed(value)
      : Effect.fail(fail(`${field}: not a valid date`));

// ---- amounts ----

/** ZenMoney's limit. */
const maxAmount = 999999999999999n;

/** Whether the decimal `digits` x 10^`exponent` is above the integer `bound`. */
const above = (digits: bigint, exponent: number, bound: bigint): boolean =>
  exponent >= 0
    ? digits * 10n ** BigInt(exponent) > bound
    : digits > bound * 10n ** BigInt(-exponent);

/**
 * Reads an amount exactly as it was written, before any rounding: at most 999999999999999 either
 * way, and, with `minimum`, at least 0.01. Then four places, half away from zero. A number has
 * passed through a float by the time it is here, so its text is the shortest that reads back as
 * the same float.
 */
const amountOf = (
  field: string,
  raw: RawAmount | null,
  minimum: boolean,
): Effect.Effect<Money.Money, ToolError> => {
  const text = raw === null ? "" : typeof raw === "number" ? String(raw) : raw.trim();
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text);
  const [, sign = "", whole = "", fraction = "", exponent = "0"] = match ?? [];
  if (match === null || (whole === "" && fraction === "") || Math.abs(Number(exponent)) > 40) {
    return Effect.fail(fail(`${field}: must be a number`));
  }
  const digits = BigInt(whole + fraction);
  const power = Number(exponent) - fraction.length;
  if (above(digits, power, maxAmount)) {
    return Effect.fail(fail(`${field}: must be at most ${maxAmount}`));
  }
  const amount = Money.parse(text);
  if (Option.isNone(amount)) {
    // Amounts are 64-bit counts of 1/10000: the range ends at 922337203685477.5807.
    return Effect.fail(
      fail(`${field}: amounts above 922337203685477 are not supported by this server`),
    );
  }
  const small = power < 0 && digits * 100n < 10n ** BigInt(-power);
  if (minimum && (sign === "-" || digits === 0n || small)) {
    return Effect.fail(fail(`${field}: must be at least 0.01`));
  }
  return Effect.succeed(amount.value);
};

/** A money amount: at least 0.01. */
export const amount = (field: string, raw: RawAmount | null) => amountOf(field, raw, true);

/** An amount that may be zero or negative (opening balances, budgets, debt goals). */
export const signedAmount = (field: string, raw: RawAmount | null) => amountOf(field, raw, false);

// ---- batches and pages ----

const uuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/** The requestId a batch that creates objects must carry. */
export const creationRequest = (
  requestId: string | null | undefined,
  creations: number,
): Effect.Effect<string, ToolError> =>
  creations > 0 && !uuid.test(requestId ?? "")
    ? Effect.fail(
        fail(
          "requestId: a UUID is required when the batch creates objects (it makes retries idempotent)",
        ),
      )
    : Effect.succeed(requestId ?? "");

/** A write batch holds 1-200 objects; one that may be left out holds 0-200. */
export const batch = <T>(
  name: string,
  items: ReadonlyArray<T> | null | undefined,
  required: boolean,
): Effect.Effect<ReadonlyArray<T>, ToolError> =>
  items === null || items === undefined
    ? required
      ? Effect.fail(fail(`${name}: required`))
      : Effect.succeed([])
    : items.length > 200 || (required && items.length === 0)
      ? Effect.fail(fail(`${name}: 1-200 items`))
      : Effect.succeed(items);

/** A list argument of `min`-`max` values. */
export const count = <T>(
  name: string,
  values: ReadonlyArray<T>,
  min: number,
  max: number,
): Effect.Effect<ReadonlyArray<T>, ToolError> =>
  values.length < min || values.length > max
    ? Effect.fail(fail(`${name}: ${min}-${max} values`))
    : Effect.succeed(values);

/** A filter list, when given, holds 1-100 values. */
export const filter = (
  name: string,
  values: ReadonlyArray<string> | null | undefined,
): Effect.Effect<ReadonlyArray<string> | undefined, ToolError> =>
  values === null || values === undefined ? Effect.succeed(undefined) : count(name, values, 1, 100);

export interface Page {
  readonly limit: number;
  readonly offset: number;
}

const badCursor = fail("cursor: invalid; pass nextCursor from the previous page unchanged");

/** The page a `limit` (default 30, 1-200) and an opaque cursor ask for. */
export const paging = (
  limit: number | null | undefined,
  cursor: string | null | undefined,
): Effect.Effect<Page, ToolError> => {
  if (limit !== null && limit !== undefined && (limit < 1 || limit > 200)) {
    return Effect.fail(fail("limit: must be 1-200"));
  }
  if (cursor === null || cursor === undefined || cursor === "") {
    return Effect.succeed({ limit: limit ?? 30, offset: 0 });
  }
  if (!/^[A-Za-z0-9_-]+$/.test(cursor)) return Effect.fail(badCursor);
  const match = /^o(\d{1,15})$/.exec(Buffer.from(cursor, "base64url").toString("latin1"));
  return match === null
    ? Effect.fail(badCursor)
    : Effect.succeed({ limit: limit ?? 30, offset: Number(match[1]) });
};

/**
 * Cuts one page; the cursor is the next offset, so rows can repeat or be skipped when the data
 * changes between two pages.
 */
export const pageOf = <T>(
  all: ReadonlyArray<T>,
  page: Page,
): { readonly rows: ReadonlyArray<T>; readonly nextCursor: string | null } => {
  const end = Math.min(page.offset + page.limit, all.length);
  return {
    rows: all.slice(page.offset, end),
    nextCursor: end >= all.length ? null : Buffer.from(`o${end}`).toString("base64url"),
  };
};
