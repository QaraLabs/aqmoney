// What the plugin host writes (the top of host.ts), checked here, at the boundary: the protocol
// lines, and inside them a plugin's scrape() result as ZenPlugins types it
// (src/types/zenmoney.ts). The lines are read with `Json.parse`, so an amount is read exactly.
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";
import * as SchemaTransformation from "effect/SchemaTransformation";

import * as Json from "../json/Json.ts";
import * as Money from "../money/Money.ts";

/** A property a plugin may leave out or send as null. */
const maybe = <S extends Schema.Top>(schema: S) => Schema.optionalKey(Schema.NullOr(schema));

/** An amount: a JSON number, or a string that writes one. */
export const Amount = Schema.Union([Schema.instanceOf(Json.Num), Schema.String]).pipe(
  Schema.decodeTo(
    Schema.BigInt,
    SchemaTransformation.transformEffect({
      decode: (value) =>
        Option.match(Money.parse(typeof value === "string" ? value : value.source), {
          // The issue names what was expected, never the value.
          onNone: () => Effect.fail(new SchemaIssue.InvalidValue({ expected: "an amount" })),
          onSome: (amount) => Effect.succeed(amount),
        }),
      encode: (amount) => Effect.succeed(new Json.Num(Money.format(amount))),
    }),
  ),
);

export const PluginAccount = Schema.Struct({
  id: maybe(Schema.String),
  type: maybe(Schema.String),
  title: maybe(Schema.String),
  /** A currency code. */
  instrument: maybe(Schema.String),
  /** Card and account numbers. */
  syncIds: maybe(Schema.Array(Json.Verbatim)),
  savings: maybe(Schema.Boolean),
  balance: maybe(Amount),
  creditLimit: maybe(Amount),
  archived: maybe(Schema.Boolean),
  // A deposit's or a loan's terms.
  startDate: maybe(Schema.String),
  startBalance: maybe(Amount),
  capitalization: maybe(Schema.Boolean),
  percent: maybe(Json.Float),
  endDateOffset: maybe(Json.Int),
  endDateOffsetInterval: maybe(Schema.String),
  payoffStep: maybe(Json.Int),
  payoffInterval: maybe(Schema.String),
});
export type PluginAccount = typeof PluginAccount.Type;

const Movement = Schema.Struct({
  /** The bank's id of the operation. */
  id: maybe(Json.Verbatim),
  /** `{id}` for an account of the same result; a counterparty's has no id, and a `type`. */
  account: maybe(Schema.Struct({ id: maybe(Schema.String), type: maybe(Schema.String) })),
  /** The amount in the operation's own currency. */
  invoice: maybe(Schema.Struct({ sum: maybe(Amount), instrument: maybe(Schema.String) })),
  sum: maybe(Amount),
  fee: maybe(Amount),
});
export type Movement = typeof Movement.Type;

export const PluginTransaction = Schema.Struct({
  hold: maybe(Schema.Boolean),
  /** An ISO timestamp. */
  date: maybe(Schema.String),
  movements: maybe(Schema.Array(Movement)),
  merchant: maybe(
    Schema.Struct({
      title: maybe(Schema.String),
      fullTitle: maybe(Schema.String),
      mcc: maybe(Json.Int),
      location: maybe(Schema.Struct({ latitude: Json.Float, longitude: Json.Float })),
    }),
  ),
  comment: maybe(Schema.String),
});
export type PluginTransaction = typeof PluginTransaction.Type;

/** What a plugin's scrape() returned. */
export interface Output {
  readonly accounts: ReadonlyArray<PluginAccount>;
  readonly transactions: ReadonlyArray<PluginTransaction>;
}

/** A line of the host. */
export const Message = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("readLine"),
    id: Json.Int,
    message: Schema.String,
    inputType: Schema.String,
    /** Base64: a captcha. */
    image: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({ type: Schema.Literal("alert"), message: Schema.String }),
  Schema.Struct({ type: Schema.Literal("data"), data: Schema.Unknown }),
  Schema.Struct({
    type: Schema.Literal("result"),
    accounts: Schema.Array(PluginAccount),
    transactions: Schema.Array(PluginTransaction),
    data: Schema.Unknown,
  }),
  Schema.Struct({ type: Schema.Literal("loaded") }),
  Schema.Struct({
    type: Schema.Literal("receipt"),
    status: Schema.String,
    fetcher: Schema.optionalKey(Schema.String),
    receipt: Schema.optionalKey(Schema.Unknown),
  }),
  Schema.Struct({
    type: Schema.Literal("error"),
    error: Schema.Struct({ name: Schema.String, message: Schema.String, fatal: Schema.Boolean }),
    data: Schema.optionalKey(Schema.Unknown),
  }),
]);
export type Message = typeof Message.Type;
