// The category suggested for a new transaction in a diff.
//
// ZenMoney's model (a venue base plus classification) is not known. Ours is our own, deterministic
// and explainable, in this order:
//  1. history: the tag the user put most often on their own transactions with the same payee;
//  2. MCC: the merchant category code mapped to a semantic category;
//  3. keywords: words and brands in the payee mapped to a semantic category.
//
// A semantic category becomes one of the user's own tags by the tag's title; no match means no
// suggestion.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as Json from "../json/Json.ts";
import * as Documents from "../sync/Documents.ts";
import * as Entities from "../sync/entities.ts";
import * as TagSuggester from "../sync/TagSuggester.ts";
import { categories, legalForms, mccs, trailingNoise } from "./categories.ts";
import type { Category } from "./categories.ts";
import * as Text from "./text.ts";

/** Bound each payee range separately, as in the indexed lookup. */
const historyLimit = 200;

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
    readonly tag: (space: number, payee: Payee) => Effect.Effect<string | undefined>;
  }
>()("aqmoney/engine/suggest/Suggest") {}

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

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const decodeTag = Schema.decodeUnknownEffect(Entities.Tag);

const make = Effect.gen(function* () {
  const documents = yield* Documents.Documents;

  const loadTags = Effect.fn("Suggest.loadTags")(function* (space: number) {
    const rows = yield* documents.ofKinds(space, ["tag"]);
    const tags = new Map<string, Tag>();
    for (const { row } of rows) {
      // A stored document that does not decode is a defect.
      const tag = yield* Effect.suspend(() => decodeTag(Json.fromPlain(row))).pipe(Effect.orDie);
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
   * Candidates match the exact text or start with the first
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
    // Limit each range in payee order (insertion order for equal names), before
    // excluding deleted transactions. One transaction can match several ranges.
    const history = yield* documents.ofKinds(space, ["transaction"]);
    const candidates = new Set<Documents.Stored>();
    for (const field of ["payee", "originalPayee"] as const) {
      for (const [low, high] of ranges.values()) {
        const matches = history.filter(({ row }) => {
          const name = row[field];
          return (
            typeof name === "string" &&
            name !== "" &&
            (field === "payee" || name !== row["payee"]) &&
            (low === high ? name === low : name.startsWith(low) && Text.compare(name, high) <= 0)
          );
        });
        if (matches.length > historyLimit) {
          matches.sort((a, b) => Text.compare(text(a.row[field]), text(b.row[field])));
        }
        for (const match of matches.slice(0, historyLimit)) {
          candidates.add(match);
        }
      }
    }

    const exact = new Map<string, Score>();
    const near = new Map<string, Score>();
    for (const { row, changed } of candidates) {
      const tag: unknown = Array.isArray(row["tag"]) ? row["tag"][0] : undefined;
      if (row["deleted"] === true || typeof tag !== "string" || tags.get(tag)?.usable !== true) {
        continue;
      }
      const date = text(row["date"]);
      const pairs = [row["payee"], row["originalPayee"]]
        .map((payee) => significant(text(payee)))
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
      const score = scores.get(tag) ?? { tag, count: 0, date: "", changed: 0 };
      const newer = date > score.date || (date === score.date && changed > score.changed);
      scores.set(tag, {
        tag,
        count: score.count + 1,
        date: newer ? date : score.date,
        changed: newer ? changed : score.changed,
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

  return Suggest.of({
    tag: Effect.fn("Suggest.tag")(function* (space: number, payee: Payee) {
      return yield* tagFor(space, yield* loadTags(space), payee);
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
      suggest: suggest.tag,
    });
  }),
).pipe(Layer.provide(layer));
