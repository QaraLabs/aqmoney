// The account key: 160 random bits that are the whole sign-in to an AqMoney account, and the only way to its data. The
// reader sees it as nine groups of four characters, the last one a check against typing mistakes.
import { sha256 } from "@noble/hashes/sha2.js";

import { randomBytes } from "./primitives.ts";
import type { Bytes } from "./primitives.ts";

const LENGTH = 20;
/** Crockford's base32: no I, L, O or U. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const newAccountKey = (): Bytes => randomBytes(LENGTH);

/** Whole groups of five bits only: 20 bytes are 32 characters, and 20 of the check's bits are four. */
function base32(bytes: Uint8Array, characters: number): string {
  let text = "";
  for (let at = 0; at < characters; at++) {
    let value = 0;
    for (let bit = at * 5; bit < at * 5 + 5; bit++) {
      value = value * 2 + (((bytes[bit >> 3] ?? 0) >> (7 - (bit & 7))) & 1);
    }
    text += ALPHABET.charAt(value);
  }
  return text;
}

const check = (key: Uint8Array) => base32(sha256(key), 4);

/** As the reader sees it: `XXXX-XXXX-…`, nine groups. */
export const showAccountKey = (key: Uint8Array): string =>
  (base32(key, 32) + check(key)).replaceAll(/.{4}(?=.)/g, "$&-");

/** What the reader typed or pasted, in any case, with any spaces and dashes; undefined when it is not a key. */
export function readAccountKey(text: string): Bytes | undefined {
  const typed = text
    .toUpperCase()
    .replaceAll(/[\s\p{Dash}]/gu, "")
    .replaceAll("O", "0")
    .replaceAll(/[IL]/g, "1");
  const values = Array.from(typed, (char) => ALPHABET.indexOf(char));
  if (values.length !== 36 || values.includes(-1)) {
    return undefined;
  }
  const key = new Uint8Array(LENGTH);
  for (const [at, value] of values.slice(0, 32).entries()) {
    for (let bit = 0; bit < 5; bit++) {
      const place = at * 5 + bit;
      key[place >> 3] = (key[place >> 3] ?? 0) | (((value >> (4 - bit)) & 1) << (7 - (place & 7)));
    }
  }
  return check(key) === typed.slice(32) ? key : undefined;
}
