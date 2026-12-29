// Receipts by their QR code, for ZenMoney's `/parse_qr_code/`. ZenMoney's own receipt fetchers
// (ZenPlugins, src/receiptFetchers) fetch them, run by the plugin host as a bank plugin is.
// Without a checkout nothing pretends to return items.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import * as PluginHost from "../banks/PluginHost.ts";
import { Amount } from "../banks/protocol.ts";
import * as ServerConfig from "../config.ts";
import * as Dictionary from "../dictionary/Dictionary.ts";
import * as Json from "../json/Json.ts";
import * as Money from "../money/Money.ts";
import type { DatabaseError } from "../persistence/Database.ts";
import { isReceiptCode } from "./qr.ts";

/** The text is not a receipt's code: no fetcher takes it. */
export class NotAReceipt extends Schema.TaggedError<NotAReceipt>()("NotAReceipt", {}) {
  override get message(): string {
    return "The code is not a receipt's";
  }
}

/** The operator does not have the receipt, or not yet. */
export class ReceiptNotFound extends Schema.TaggedError<ReceiptNotFound>()("ReceiptNotFound", {}) {
  override get message(): string {
    return "The receipt was not found";
  }
}

/** A fetcher failed, or answered what is not a receipt. Never the code: it names a purchase. */
export class ReceiptFailed extends Schema.TaggedError<ReceiptFailed>()("ReceiptFailed", {
  /** A fetcher's error class, the host's failure, `timeout` or `shape`. */
  reason: Schema.String,
}) {
  override get message(): string {
    return `The receipt could not be fetched: ${this.reason}`;
  }
}

const maybe = <S extends Schema.Top>(schema: S) => Schema.optionalKey(Schema.NullOr(schema));

/** The part of ZenPlugins' receipt (src/types/receiptFetcher.ts) that ZenMoney's answer has. */
const FetchedReceipt = Schema.Struct({
  issuedAt: Schema.Struct({ date: Schema.String, time: maybe(Schema.String) }),
  currency: Schema.String,
  totalAmount: Amount,
  operation: Schema.String,
  merchant: maybe(
    Schema.Struct({
      name: maybe(Schema.String),
      address: maybe(Schema.String),
      identifiers: maybe(
        Schema.Array(Schema.Struct({ value: Schema.String, scheme: Schema.String })),
      ),
    }),
  ),
  payments: maybe(Schema.Array(Schema.Struct({ method: Schema.String, amount: Amount }))),
  items: maybe(
    Schema.Array(
      Schema.Struct({
        name: Schema.String,
        quantity: Amount,
        unitPrice: maybe(Amount),
        originalUnitPrice: maybe(Amount),
        totalAmount: Amount,
      }),
    ),
  ),
});
const decodeReceipt = Schema.decodeUnknownEffect(FetchedReceipt);

const number = (amount: Money.Money) => new Json.Num(Money.format(amount));
const numberOrNull = (amount: Money.Money | null | undefined) =>
  Predicate.isNullish(amount) ? null : number(amount);

/**
 * ZenMoney's answer, its keys in ZenMoney's order (answers of December 2026 to two receipts of
 * consumer.wofd.kz).
 */
const answer = (receipt: typeof FetchedReceipt.Type, instrument: number | undefined) => {
  const { merchant } = receipt;
  const time = receipt.issuedAt.time ?? "";
  const paid = (methods: ReadonlyArray<string>) => {
    const amounts = (receipt.payments ?? []).filter(({ method }) => methods.includes(method));
    return amounts.length === 0 ? null : number(amounts.reduce((sum, p) => sum + p.amount, 0n));
  };
  return {
    sum: number(receipt.totalAmount),
    instrument: instrument ?? null,
    date: receipt.issuedAt.date,
    // ZenMoney: "19:29:57.000".
    time: time === "" ? null : time.includes(".") ? time : `${time}.000`,
    operation: receipt.operation,
    payee: merchant?.name ?? null,
    address: merchant?.address ?? null,
    // A guess: ZenMoney answered null for a Kazakh receipt whose fetcher reports the seller's
    // BIN, so only a Russian INN is passed on.
    inn:
      merchant?.identifiers?.findLast(({ scheme }) => scheme.toUpperCase() === "INN")?.value ??
      null,
    cashSum: paid(["cash"]),
    // A guess for cashless: ZenMoney has no other field for it.
    cardSum: paid(["card", "cashless"]),
    items: (receipt.items ?? []).map((item) => ({
      name: item.name,
      quantity: number(item.quantity),
      sum: number(item.totalAmount),
      price: numberOrNull(item.unitPrice ?? item.originalUnitPrice),
    })),
  };
};

export class Receipts extends Context.Service<
  Receipts,
  {
    /** The receipt of a QR code's text as ZenMoney answers it, to be written as JSON. */
    readonly byCode: (
      code: string,
    ) => Effect.Effect<
      ReturnType<typeof answer>,
      NotAReceipt | ReceiptNotFound | ReceiptFailed | DatabaseError
    >;
  }
>()("aqmoney/server/receipts/Receipts") {}

/** How long the fetchers have for one code. */
const fetchTimeout = "60 seconds";

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dictionary = yield* Dictionary.Dictionary;
  const host = yield* PluginHost.PluginHost;
  const { zenPlugins } = yield* ServerConfig.ServerConfig;
  const root = path.join(zenPlugins, "src", "receiptFetchers");

  /** The first of `<name>.ts` and `<name>.js` in a fetcher's directory. */
  const moduleOf = Effect.fnUntraced(function* (directory: string, name: string) {
    for (const file of [`${name}.ts`, `${name}.js`]) {
      const candidate = path.join(root, directory, file);
      if (yield* Effect.orElseSucceed(fs.exists(candidate), () => false)) {
        return candidate;
      }
    }
    return undefined;
  });

  /** The fetchers of the checkout, read each time: the checkout can be updated meanwhile. */
  const fetchers = Effect.gen(function* () {
    const names = yield* Effect.orElseSucceed(fs.readDirectory(root), () => []);
    const found: Array<PluginHost.Fetcher> = [];
    for (const name of names.toSorted((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
      const manifest = yield* moduleOf(name, "ZenmoneyManifest");
      const entry = yield* moduleOf(name, "index");
      if (manifest !== undefined && entry !== undefined) {
        found.push({ name, manifest, entry });
      }
    }
    return found;
  });

  return Receipts.of({
    byCode: Effect.fn("Receipts.byCode")(function* (code) {
      const available = yield* fetchers;
      if (available.length === 0) {
        return yield* isReceiptCode(code) ? new ReceiptNotFound() : new NotAReceipt();
      }
      const { receipt, status } = yield* host.receipt(code, available).pipe(
        Effect.timeoutOrElse({
          duration: fetchTimeout,
          orElse: () => Effect.fail(new ReceiptFailed({ reason: "timeout" })),
        }),
        Effect.catchTags({
          // The class of the fetcher's error; its words can quote the receipt.
          PluginFailed: ({ kind }) => Effect.fail(new ReceiptFailed({ reason: kind })),
          HostFailed: ({ reason }) => Effect.fail(new ReceiptFailed({ reason })),
        }),
      );
      // No fetcher takes the code: ZenMoney's answer to garbage (probe 224).
      if (status === "notApplicable") {
        return yield* new NotAReceipt();
      }
      if (status !== "found") {
        return yield* new ReceiptNotFound();
      }
      const fetched = yield* Effect.mapError(
        decodeReceipt(receipt),
        () => new ReceiptFailed({ reason: "shape" }),
      );
      return answer(fetched, yield* dictionary.instrumentId(fetched.currency.toUpperCase()));
    }),
  });
});

export const layer = Layer.effect(Receipts, make);
