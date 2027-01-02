// Text folding shared by the classification data and the model.

const letter = /^\p{L}$/u;
const digit = /^\p{Nd}$/u;

/** Folds text to lower-case words: ё is е, apostrophes vanish, other non-letters and non-digits split words. */
export const fields = (text: string): Array<string> => {
  let out = "";
  for (const raw of text) {
    // Lower case of one code point is one code point: İ is i.
    const [ch = raw] = raw.toLowerCase();
    if (ch === "ё") {
      out += "е";
    } else if (ch === "'" || ch === "’" || ch === "`") {
      continue;
    } else {
      out += letter.test(ch) || digit.test(ch) ? ch : " ";
    }
  }
  return out.split(" ").filter((word) => word !== "");
};

/** The folded text with a space on both sides, for `matchWord`. */
export const padded = (text: string): string => ` ${fields(text).join(" ")} `;

/** Whether `word` occurs at a word start of a padded text (see categories.ts). */
export const matchWord = (text: string, word: string): boolean => text.includes(` ${word}`);

/** The number of code points. */
export const length = (text: string): number => Array.from(text).length;

/** How many of a word's code points are digits. */
export const digits = (word: string): number =>
  Array.from(word).filter((ch) => digit.test(ch)).length;

/** Code point order agrees with the UTF-8 order of the recorded payee ranges. */
export const compare = (a: string, b: string): number => {
  for (let i = 0; i < a.length && i < b.length;) {
    const left = a.codePointAt(i) ?? 0;
    const right = b.codePointAt(i) ?? 0;
    if (left !== right) {
      return left - right;
    }
    i += left > 0xff_ff ? 2 : 1;
  }
  return a.length - b.length;
};
