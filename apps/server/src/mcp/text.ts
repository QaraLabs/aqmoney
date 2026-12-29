// How names are compared: case, ё and white space folded, and Cyrillic read in Latin letters, so
// a search finds "Магнум" by "magnum".

/** The runs of text between white space. */
export const words = (text: string): ReadonlyArray<string> =>
  text.split(/\s+/u).filter((word) => word !== "");

/** Lower case, ё folded to е, white space collapsed. */
export const normalize = (text: string): string =>
  words(text.toLowerCase().replaceAll("ё", "е")).join(" ");

/** Orders names the way lists show them. */
export const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Orders items by their normalised name, then by `then`. */
export const byName =
  <T>(name: (item: T) => string, then: (a: T, b: T) => number) =>
  (a: T, b: T): number =>
    compare(normalize(name(a)), normalize(name(b))) || then(a, b);

const transliteration = new Map(
  Object.entries({
    а: "a",
    б: "b",
    в: "v",
    г: "g",
    д: "d",
    е: "e",
    ж: "zh",
    з: "z",
    и: "i",
    й: "y",
    к: "k",
    л: "l",
    м: "m",
    н: "n",
    о: "o",
    п: "p",
    р: "r",
    с: "s",
    т: "t",
    у: "u",
    ф: "f",
    х: "h",
    ц: "ts",
    ч: "ch",
    ш: "sh",
    щ: "sch",
    ъ: "",
    ы: "y",
    ь: "",
    э: "e",
    ю: "yu",
    я: "ya",
    ә: "a",
    ғ: "g",
    қ: "k",
    ң: "n",
    ө: "o",
    ұ: "u",
    ү: "u",
    һ: "h",
    і: "i",
  }),
);

// Latin spellings that transliteration makes ambiguous: "Яндекс" and "Yandex" compare equal.
const foldings = [
  ["kh", "h"],
  ["x", "ks"],
  ["ja", "ya"],
  ["ju", "yu"],
  ["w", "v"],
  ["c", "k"],
  ["q", "k"],
] as const;

/** The normalised text in Latin letters, punctuation dropped. */
export const latin = (text: string): string => {
  let out = "";
  for (const letter of normalize(text)) {
    out += transliteration.get(letter) ?? (/^[\p{L}\p{Nd} ]$/u.test(letter) ? letter : "");
  }
  return foldings.reduce((folded, [from, to]) => folded.replaceAll(from, to), out);
};

/** How well a name answers a query, best first. */
export const ranks = ["exact", "prefix", "substring", "fuzzy"] as const;

/** The Levenshtein distance in code points. */
const distance = (a: string, b: string): number => {
  const [from, to] = [Array.from(a), Array.from(b)];
  let previous = Array.from({ length: to.length + 1 }, (_, j) => j);
  for (const [i, letter] of from.entries()) {
    const current = [i + 1];
    for (const [j, other] of to.entries()) {
      current.push(
        Math.min(
          (previous[j + 1] ?? 0) + 1,
          (current[j] ?? 0) + 1,
          (previous[j] ?? 0) + (letter === other ? 0 : 1),
        ),
      );
    }
    previous = current;
  }
  return previous[to.length] ?? 0;
};

const rankForms = (query: string, name: string): number => {
  if (query === name) {
    return 0;
  }
  if (name.startsWith(query) || name.includes(` ${query}`)) {
    return 1;
  }
  const fragments = words(query);
  if (fragments.every((fragment) => name.includes(fragment))) {
    return 2;
  }
  const close = (fragment: string): boolean => {
    const length = Array.from(fragment).length;
    const limit = length > 5 ? 2 : 1;
    // A fragment may also be a misspelt start of a longer word.
    return (
      length >= 3 &&
      words(name).some((word) => {
        const letters = Array.from(word);
        return (
          distance(fragment, word) <= limit ||
          (letters.length > length &&
            distance(fragment, letters.slice(0, length).join("")) <= limit)
        );
      })
    );
  };
  return fragments.every(close) ? 3 : ranks.length;
};

/**
 * Ranks a name against a query, as an index of `ranks` (`ranks.length` for no match): exact,
 * prefix (of the name or of a word), substring (every fragment of the query is found), fuzzy
 * (every fragment is within a small edit distance of a word). The text as written and its Latin
 * form both count.
 */
export const rank = (query: string, name: string): number =>
  Math.min(
    ...[normalize, latin].map((form) => {
      const [q, n] = [form(query), form(name)];
      return q === "" || n === "" ? ranks.length : rankForms(q, n);
    }),
  );
