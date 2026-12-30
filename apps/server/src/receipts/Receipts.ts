// Fetch only the fiscal operator's public endpoint. Never follow a URL from the QR code.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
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

const Ticket = Schema.Struct({
  found: Schema.Literals([0, 1, "0", "1"]),
  ticket: Schema.optional(Schema.Array(Schema.Struct({ text: Schema.String }))),
});
// "Касса не найдена": WOFD answers it with a 400, KOFD with a 200 and inside `error`.
const NoTill = Schema.Struct({ code: Schema.Literal(5) });
const Answer = Schema.Union([
  Ticket,
  Schema.Struct({ data: Ticket }),
  NoTill,
  Schema.Struct({ error: NoTill }),
]);
const decode = Schema.decodeUnknownOption(Answer);

/** The printed lines of an operator's answer; undefined when it has no such receipt. */
export function linesOf(answer: unknown) {
  const value = Option.getOrThrowWith(decode(answer), () => new ReceiptFailed({ reason: "shape" }));
  if ("code" in value || "error" in value) {
    return undefined;
  }
  const ticket = "data" in value ? value.data : value;
  return Number(ticket.found) === 0 ? undefined : (ticket.ticket ?? []);
}

export function operatorUrl(code: string) {
  if (!URL.canParse(code)) {
    return;
  }
  const url = new URL(code);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port) {
    return;
  }
  const domain = /^(?:consumer|cabinet)\.(wofd|kofd)\.kz$/.exec(url.hostname)?.[1];
  const f = url.searchParams.get("f") ?? "";
  const i = url.searchParams.get("i") ?? "";
  const date = /^(\d{4})(\d{2})(\d{2})T\d{6}$/.exec(url.searchParams.get("t") ?? "");
  if (!domain || !date || !/^\d+$/.test(f) || !/^\d+$/.test(i)) {
    return;
  }
  const target = new URL(
    domain === "wofd"
      ? "https://cabinet.wofd.kz/api/tickets"
      : "https://cabinet.kofd.kz/api/tickets",
  );
  target.search = new URLSearchParams({
    registrationNumber: f,
    ticketNumber: i,
    ticketDate: date.slice(1, 4).join("-"),
  }).toString();
  return target;
}

function amount(text: string) {
  const parsed = Money.parse(text.replaceAll(/[\s₸]/g, "").replace(",", "."));
  if (Option.isNone(parsed)) {
    throw new ReceiptFailed({ reason: "amount" });
  }
  return parsed.value;
}
const number = (value: Money.Money) => new Json.Num(Money.format(value));

// A ticket is a sequence of printed lines. Fail closed on a partial basket.
export function parseTicket(
  rows: ReadonlyArray<{ readonly text: string }>,
  instrument: number | undefined,
) {
  const lines = rows.map((row) => row.text.trim());
  const print = lines.join("\n");
  const date = /(\d\d)\.(\d\d)\.(\d{4})\s+(\d\d:\d\d:\d\d)/.exec(print);
  const total = /(?:^|\/)ИТОГО:?[ \t]*\n?([\d ,.]+)₸?/m.exec(print);
  const start = lines.findIndex((line) => /^\*+$/.test(line));
  const end = lines.findIndex((line, i) => i > start && /^-+$/.test(line));
  if (!date || !total?.[1] || start < 1 || end <= start) {
    throw new ReceiptFailed({ reason: "shape" });
  }
  const items: Array<{ name: string; quantity: Json.Num; price: Json.Num; sum: Money.Money }> = [];
  let name: Array<string> = [];
  let sign = 0n;
  for (const line of lines.slice(start + 1, end)) {
    if (!line || /^(?:[GN]TIN:|(?:ҚҚС\/)?НДС\s)/.test(line)) {
      continue;
    }
    const price = /^([\d.,]+)\s*\([^)]+\)\s*[x×]\s*([\d .,]+)₸?\s*=\s*([\d .,]+)₸?$/.exec(line);
    if (price && name.length) {
      items.push({
        name: name.join(" ").replace(/\s*\(КОД:\d+\)$/, ""),
        quantity: number(amount(price[1] ?? "")),
        price: number(amount(price[2] ?? "")),
        sum: amount(price[3] ?? ""),
      });
      name = [];
    } else if (line.endsWith("/НАЦЕНКА") || line.endsWith("/СКИДКА")) {
      sign = line.endsWith("/СКИДКА") ? -1n : 1n;
    } else if (line.startsWith("Коррекция округления ") && sign && items.length) {
      const last = items.at(-1);
      if (last) {
        last.sum += sign * amount(line.slice("Коррекция округления ".length));
      }
      sign = 0n;
    } else {
      name.push(line);
    }
  }
  const sum = amount(total[1]);
  if (
    name.length ||
    sign ||
    !items.length ||
    !Option.contains(Money.sum(items.map((i) => i.sum)), sum)
  ) {
    throw new ReceiptFailed({ reason: "total" });
  }
  const payment = (kind: string) => {
    const match = lines.find((line) => line.includes(kind + ":"));
    return match ? number(amount(match.slice(match.lastIndexOf(":") + 1))) : null;
  };
  const bin = lines.findIndex((line) => /БИН\s*\d+/.test(line));
  const address = lines.findIndex((line, i) => i > end && /^(?:г\.|район )/.test(line));
  const ofd = lines.findIndex((line, i) => i > address && line.startsWith("ФДО:"));
  return {
    sum: number(sum),
    instrument: instrument ?? null,
    date: [date[3], date[2], date[1]].join("-"),
    time: date[4] + ".000",
    operation: print.includes("Продажа") ? "sale" : "unknown",
    payee:
      lines
        .slice(0, bin > 0 ? bin : 1)
        .join(" ")
        .trim() || null,
    address: address >= 0 && ofd > address ? lines.slice(address, ofd).join(" ") : null,
    inn: null,
    cashSum: payment("Наличные"),
    cardSum: payment("Банковская карта"),
    items: items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      sum: number(item.sum),
      price: item.price,
    })),
  };
}

export class Receipts extends Context.Service<
  Receipts,
  {
    readonly byCode: (
      code: string,
    ) => Effect.Effect<
      ReturnType<typeof parseTicket>,
      NotAReceipt | ReceiptNotFound | ReceiptFailed | DatabaseError
    >;
  }
>()("aqmoney/server/receipts/Receipts") {}

export const layer = Layer.effect(
  Receipts,
  Effect.gen(function* () {
    const dictionary = yield* Dictionary.Dictionary;
    return Receipts.of({
      byCode: Effect.fn("Receipts.byCode")(function* (code) {
        if (!isReceiptCode(code)) {
          return yield* new NotAReceipt();
        }
        const url = operatorUrl(code);
        if (!url) {
          return yield* new ReceiptNotFound();
        }
        const response = yield* Effect.tryPromise({
          try: async (signal) => {
            const res = await fetch(url, { redirect: "manual", signal });
            if (res.status === 404) {
              return { found: 0 };
            }
            if (!res.ok && res.status !== 400) {
              throw new Error();
            }
            const data: unknown = await res.json();
            return data;
          },
          catch: () => new ReceiptFailed({ reason: "operator" }),
        }).pipe(
          Effect.timeoutOrElse({
            duration: "20 seconds",
            orElse: () => Effect.fail(new ReceiptFailed({ reason: "timeout" })),
          }),
        );
        const lines = yield* Effect.try({
          try: () => linesOf(response),
          catch: () => new ReceiptFailed({ reason: "shape" }),
        });
        if (lines === undefined) {
          return yield* new ReceiptNotFound();
        }
        const instrument = yield* dictionary.instrumentId("KZT");
        return yield* Effect.try({
          try: () => parseTicket(lines, instrument),
          catch: () => new ReceiptFailed({ reason: "shape" }),
        });
      }),
    });
  }),
);
