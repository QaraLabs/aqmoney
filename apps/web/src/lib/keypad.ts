// What a key of the amount keypad does to the text of an amount field (components/money/keypad.tsx).
// The text stays what `evaluateAmount` reads: numbers, and arithmetic on them.

export const OPERATORS = ["÷", "×", "−", "+"] as const;
export type KeypadKey =
  | { type: "digit"; digit: string }
  | { type: "operator"; operator: (typeof OPERATORS)[number] }
  | { type: "decimal"; mark: string }
  | { type: "back" }
  | { type: "clear" };

const TRAILING_OPERATOR = /[+\-*/−×÷]\s*$/;

/** The text with its thousands grouped, as `amountInputText` groups them, and the caret kept on its digit. */
function grouped(text: string, caret: number): { text: string; caret: number } {
  const digitsBefore = text.slice(0, caret).replace(/\s/g, "").length;
  const next = text
    .replace(/\s/g, "")
    .replace(/[\d.,]+/g, (number) =>
      number.replace(/^\d+/, (whole) => whole.replace(/\B(?=(\d{3})+$)/g, " ")),
    );
  let at = 0;
  for (let seen = 0; seen < digitsBefore; at++) if (next[at] !== " ") seen++;
  return { text: next, caret: at };
}

/** The text and the caret after `key` is pressed with `start`–`end` selected. */
export function pressKey(
  text: string,
  start: number,
  end: number,
  key: KeypadKey,
): { text: string; caret: number } {
  const next = pressed(text, start, end, key);
  return grouped(next.text, next.caret);
}

function pressed(
  text: string,
  start: number,
  end: number,
  key: KeypadKey,
): { text: string; caret: number } {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const insert = (head: string, typed: string) => ({
    text: head + typed + after,
    caret: head.length + typed.length,
  });

  switch (key.type) {
    case "clear":
      return { text: "", caret: 0 };
    case "back":
      // a grouping space is not a key the reader pressed: the digit before it goes too
      return insert(start === end ? before.replace(/.\s*$/, "") : before, "");
    case "digit":
      // "0" waits for a decimal mark; another digit takes its place
      return insert(before.replace(/(^|[+\-*/−×÷(])0$/, "$1"), key.digit);
    case "operator":
      if (before.trim() === "") return { text, caret: start };
      return insert(before.replace(TRAILING_OPERATOR, ""), key.operator);
    case "decimal": {
      const number = (/[\d.,\s]*$/.exec(before)?.[0] ?? "") + (/^[\d.,\s]*/.exec(after)?.[0] ?? "");
      if (/[.,]/.test(number)) return { text, caret: start };
      return insert(before, /\d\s*$/.test(before) ? key.mark : `0${key.mark}`);
    }
  }
}
