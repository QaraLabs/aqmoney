// The category suggested for a payee: `/v8/suggest/`, and a new transaction of a diff.
//
// ZenMoney's model (a venue base plus classification) is not known. Ours is our own, deterministic
// and explainable, in this order:
//  1. history: the tag the user put most often on their own transactions with the same payee;
//  2. MCC: the merchant category code mapped to a semantic category;
//  3. keywords: words and brands in the payee mapped to a semantic category.
//
// A semantic category becomes one of the user's own tags by the tag's title; no match means no
// suggestion.
import { and, eq, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as Json from "../json/Json.ts";
import * as Database from "../persistence/Database.ts";
import { objects } from "../persistence/schema/documents.ts";
import * as Entities from "../sync/entities.ts";
import * as TagSuggester from "../sync/TagSuggester.ts";
import { categories, legalForms, mccs, trailingNoise } from "./categories.ts";
import type { Category } from "./categories.ts";
import * as Text from "./text.ts";

/** Caps one array request: each element reads the user's history. ZenMoney's limit is not recorded. */
const maxItems = 1000;

/** Bounds the rows one index range of a history lookup reads. */
const historyLimit = 200;

/** The array of a request holds more elements than one request may. */
export class TooManyItems extends Schema.TaggedError<TooManyItems>()("TooManyItems", {
  limit: Schema.Number,
}) {
  override get message(): string {
    return `The request holds more than ${this.limit} elements`;
  }
}

/** What a suggestion is made from. */
export interface Payee {
  readonly payee: string;
  readonly originalPayee: string;
  readonly mcc: number | null;
}

export class Suggest extends Context.Service<
  Suggest,
  {
    /** The id of the user's tag for a payee, or undefined for no suggestion. */
    readonly tag: (
      space: number,
      payee: Payee,
    ) => Effect.Effect<string | undefined, Database.DatabaseError>;
    /**
     * Answers the body of a `/v8/suggest/` request, read with `Json.parse`: an object gives an
     * object, an array gives an array with each element answered.
     */
    readonly answer: (
      space: number,
      body: unknown,
    ) => Effect.Effect<unknown, TooManyItems | Database.DatabaseError>;
  }
>()("aqmoney/server/suggest/Suggest") {}

/** One of the user's tags, with the category its title means. */
interface Tag {
  readonly id: string;
  readonly title: string;
  readonly child: boolean;
  /** Not archived and shown for expenses. */
  readonly usable: boolean;
  /** "" when the title means none; `weight` is the length of the word that named it. */
  readonly category: string;
  readonly weight: number;
}

type Tags = ReadonlyMap<string, Tag>;

/** The category of the longest matching word of a padded text; earlier categories win ties. */
const longest = (text: string, words: (category: Category) => ReadonlyArray<string>) => {
  let best = { name: "", length: 0 };
  for (const category of categories) {
    for (const word of words(category)) {
      const length = Text.length(word);
      if (length > best.length && Text.matchWord(text, word)) {
        best = { name: category.name, length };
      }
    }
  }
  return best;
};

// The child tag over its parent, then the longer matching word, then title and id order.
const preferred = (a: Tag, b: Tag): number =>
  Number(b.child) - Number(a.child) ||
  b.weight - a.weight ||
  Text.compare(a.title, b.title) ||
  Text.compare(a.id, b.id);

/**
 * The user's tag whose title means the category, or its fallback. Every category here is an
 * expense, so tags hidden for expenses are skipped (not known for ZenMoney).
 */
const forCategory = (tags: Tags, name: string): string | undefined => {
  for (
    let category = name;
    category !== "";
    category = categories.find((other) => other.name === category)?.fallback ?? ""
  ) {
    const [best] = [...tags.values()]
      .filter((tag) => tag.usable && tag.category === category)
      .sort(preferred);
    if (best !== undefined) {
      return best.id;
    }
  }
  return undefined;
};

/**
 * The folded payee without numbers, terminal ids, legal forms and trailing place names, so that
 * "MAGNUM CASH&CARRY ALMATY KZ" and "Magnum Cash&Carry" compare equal.
 */
const significant = (text: string): ReadonlyArray<string> => {
  let words = Text.fields(text).filter((word) => {
    const digits = Text.digits(word);
    return digits < 3 && digits !== Text.length(word);
  });
  while (words.length > 1 && legalForms.has(words[0] ?? "")) {
    words = words.slice(1);
  }
  while (
    words.length > 1 &&
    (trailingNoise.has(words.at(-1) ?? "") || legalForms.has(words.at(-1) ?? ""))
  ) {
    words = words.slice(0, -1);
  }
  return words;
};

/** Whether one word list starts with the other and the shared start is a real word. */
const related = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean => {
  const [short, long] = a.length > b.length ? [b, a] : [a, b];
  const [first] = short;
  return (
    first !== undefined &&
    Text.length(first) >= 3 &&
    short.every((word, index) => word === long[index])
  );
};

/** Upper case of one code point when that is one code point, else the character itself. */
const upper = (ch: string): string => {
  const up = ch.toUpperCase();
  return Text.length(up) === 1 ? up : ch;
};

/** How often the user chose a tag for a payee, and when last. */
interface Score {
  readonly tag: string;
  readonly count: number;
  readonly date: string;
  readonly changed: number;
}

// The most used, then the most recent, then id order.
const ahead = (a: Score, b: Score): number =>
  b.count - a.count ||
  Text.compare(b.date, a.date) ||
  b.changed - a.changed ||
  Text.compare(a.tag, b.tag);

/** The mcc of a request: a number, or a string of digits. */
const mccOf = (value: unknown): number | null =>
  Json.integer(
    typeof value === "string" && /^[+-]?\d+$/.test(value)
      ? new Json.Num(value.replace(/^\+/, ""))
      : value,
  ) ?? null;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const decodeTag = Schema.decodeUnknownEffect(Entities.Tag);

// `{}` (probe 007), `{"payee": ""}` and non-object elements (probe 286) come back as they
// are: ZenMoney only enriches an object when payee, originalPayee or comment is non-empty.
const hasInput = (item: Json.Members) =>
  text(item["payee"]) !== "" || text(item["originalPayee"]) !== "" || text(item["comment"]) !== "";

const make = Effect.gen(function* () {
  const db = yield* Database.Database;

  const loadTags = Effect.fn("Suggest.loadTags")(function* (space: number) {
    const rows = yield* db
      .select({ data: objects.data })
      .from(objects)
      .where(and(eq(objects.space, space), eq(objects.kind, "tag")))
      .pipe(Database.failed("read the tags"));
    const tags = new Map<string, Tag>();
    for (const row of rows) {
      // A stored document that does not decode is a defect.
      const tag = yield* Effect.suspend(() => decodeTag(Json.parse(row.data))).pipe(Effect.orDie);
      const meaning = longest(Text.padded(tag.title), (category) => category.titles);
      tags.set(tag.id, {
        id: tag.id,
        title: tag.title,
        child: tag.parent !== null,
        usable: !tag.archive && tag.showOutcome,
        category: meaning.name,
        weight: meaning.length,
      });
    }
    return tags;
  });

  /**
   * The tag the user chose most often for this payee: exact matches of the significant words
   * first, else payees where one starts with the other ("Magnum" and "Magnum Cash Carry").
   *
   * Candidates are fetched through the payee indexes by the exact text or by the first
   * significant word in lower, upper or title case, so a stored payee that starts with other text
   * ("ТОО Magnum") or another casing ("mAgnum") is not found.
   */
  const fromHistory = Effect.fn("Suggest.fromHistory")(function* (
    space: number,
    tags: Tags,
    payees: ReadonlyArray<string>,
  ) {
    const queries: Array<ReadonlyArray<string>> = [];
    const ranges = new Map<string, readonly [string, string]>();
    const range = (low: string, high: string) => ranges.set(`${low}\n${high}`, [low, high]);
    for (const payee of payees) {
      const words = significant(payee);
      const [first] = words;
      if (first === undefined) {
        continue;
      }
      queries.push(words);
      range(payee, payee);
      const [head = "", ...rest] = Array.from(first);
      for (const start of [first, Array.from(first, upper).join(""), upper(head) + rest.join("")]) {
        range(start, `${start}\u{10FFFF}`);
      }
    }
    if (queries.length === 0) {
      return undefined;
    }
    // Each range reads at most `historyLimit` ids from an index alone: INDEXED BY makes a plan
    // that would scan the user's transactions an error. One query a range, as a Durable Object
    // takes no more than five in a UNION.
    const ids = new Set<string>();
    for (const [index, column, predicate] of [
      [
        "objects_payee_idx",
        "data->>'$.payee'",
        "data->>'$.payee' IS NOT NULL AND data->>'$.payee' != ''",
      ],
      [
        "objects_original_payee_idx",
        "data->>'$.originalPayee'",
        "data->>'$.originalPayee' IS NOT NULL AND data->>'$.originalPayee' != '' AND data->>'$.originalPayee' IS NOT data->>'$.payee'",
      ],
    ] as const) {
      for (const [low, high] of ranges.values()) {
        const found = yield* (
          db
            // Drizzle does not see the table inside the raw FROM.
            .select({ id: sql<string>`id` })
            .from(sql`${objects} INDEXED BY ${sql.raw(index)}`)
            .where(
              sql`space = ${space} AND kind = 'transaction' AND ${sql.raw(predicate)} AND ${sql.raw(column)} BETWEEN ${low} AND ${high}`,
            )
            .limit(historyLimit)
            .pipe(Database.failed("find a payee's transactions"))
        );
        for (const { id } of found) {
          ids.add(id);
        }
      }
    }
    if (ids.size === 0) {
      return undefined;
    }
    const rows = yield* db
      .select({
        payee: sql<string | null>`${objects.data}->>'$.payee'`,
        originalPayee: sql<string | null>`${objects.data}->>'$.originalPayee'`,
        tag: sql<string | null>`${objects.data}->>'$.tag[0]'`,
        date: sql<string>`coalesce(${objects.data}->>'$.date', '')`,
        changed: objects.changed,
      })
      .from(objects)
      .where(
        and(
          eq(objects.space, space),
          eq(objects.kind, "transaction"),
          sql`${objects.id} IN (SELECT value FROM json_each(${JSON.stringify([...ids])}))`,
          sql`NOT coalesce(${objects.data}->>'$.deleted', 0)`,
        ),
      )
      .pipe(Database.failed("read a payee's transactions"));

    const exact = new Map<string, Score>();
    const near = new Map<string, Score>();
    for (const row of rows) {
      if (row.tag === null || tags.get(row.tag)?.usable !== true) {
        continue;
      }
      const pairs = [row.payee, row.originalPayee]
        .map((payee) => significant(payee ?? ""))
        .flatMap((words) => queries.map((query) => [words, query] as const));
      const scores = pairs.some(
        ([words, query]) => words.length > 0 && words.join(" ") === query.join(" "),
      )
        ? exact
        : pairs.some(([words, query]) => related(words, query))
          ? near
          : undefined;
      if (scores === undefined) {
        continue;
      }
      const score = scores.get(row.tag) ?? { tag: row.tag, count: 0, date: "", changed: 0 };
      const newer =
        row.date > score.date || (row.date === score.date && row.changed > score.changed);
      scores.set(row.tag, {
        tag: row.tag,
        count: score.count + 1,
        date: newer ? row.date : score.date,
        changed: newer ? row.changed : score.changed,
      });
    }
    const [best] = [...(exact.size > 0 ? exact : near).values()].sort(ahead);
    return best?.tag;
  });

  const tagFor = Effect.fn("Suggest.tagFor")(function* (
    space: number,
    tags: Tags,
    { payee, originalPayee, mcc }: Payee,
  ) {
    if (tags.size === 0) {
      return undefined;
    }
    if (payee.trim() === "" && originalPayee.trim() === "" && mcc === null) {
      return undefined;
    }
    const learned = yield* fromHistory(space, tags, [payee, originalPayee]);
    if (learned !== undefined) {
      return learned;
    }
    const code =
      mcc === null ? undefined : mccs.find((range) => mcc >= range.lo && mcc <= range.hi);
    return (
      (code && forCategory(tags, code.cat)) ??
      forCategory(
        tags,
        longest(Text.padded(`${payee} ${originalPayee}`), (category) => category.payees).name,
      )
    );
  });

  /**
   * Answers one object. The sent keys keep their order and the answer's follow in ZenMoney's
   * (probes 000, 003, 004, 006, 009). Not recorded, our choice: a given `merchant`,
   * `merchantVenue` or `tag` keeps its place but gets our value.
   */
  const element = Effect.fn("Suggest.element")(function* (
    space: number,
    tags: Tags,
    sent: Json.Members,
  ) {
    const payee = text(sent["payee"]);
    const originalPayee = text(sent["originalPayee"]);
    // Comments are not read: ZenMoney suggested nothing for a comment alone (probe 006), and a
    // diff's suggestion has no comment, so a transaction gets the same tag both ways.
    const tag = yield* tagFor(space, tags, { payee, originalPayee, mcc: mccOf(sent["mcc"]) });
    return {
      ...sent,
      comment: sent["comment"] ?? null,
      // The payee, else the original one (probe 003), else null (probe 006).
      payee: payee !== "" ? payee : originalPayee !== "" ? originalPayee : null,
      // Sent merchant and tag are preserved (probe 337); there is no venue base here.
      merchant: sent["merchant"] ?? null,
      merchantVenue: null,
      tag: sent["tag"] ?? (tag === undefined ? null : [tag]),
    };
  });

  return Suggest.of({
    tag: Effect.fn("Suggest.tag")(function* (space: number, payee: Payee) {
      return yield* tagFor(space, yield* loadTags(space), payee);
    }),
    answer: Effect.fn("Suggest.answer")(function* (space: number, body: unknown) {
      const items: ReadonlyArray<unknown> | undefined = Array.isArray(body) ? body : undefined;
      if (items !== undefined && items.length > maxItems) {
        return yield* new TooManyItems({ limit: maxItems });
      }
      const tags = yield* loadTags(space);
      const one = (item: unknown): Effect.Effect<unknown, Database.DatabaseError> =>
        Json.isMembers(item) && hasInput(item) ? element(space, tags, item) : Effect.succeed(item);
      return items === undefined ? yield* one(body) : yield* Effect.forEach(items, one);
    }),
  });
});

export const layer = Layer.effect(Suggest, make);

/** The suggester of the sync engine: a new transaction gets the tag `/v8/suggest/` would answer. */
export const layerTagSuggester = Layer.effect(
  TagSuggester.TagSuggester,
  Effect.gen(function* () {
    const suggest = yield* Suggest;
    return TagSuggester.TagSuggester.of({
      // A suggestion is optional, so a failed read means none: the push it runs in reports a
      // broken database on its own next statement.
      suggest: (space, transaction) =>
        suggest.tag(space, transaction).pipe(Effect.catch(() => Effect.succeed(undefined))),
    });
  }),
).pipe(Layer.provide(layer));
