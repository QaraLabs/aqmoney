// How everything is sealed, on a device and for the server: AES-256-GCM under a key made for one purpose, over the data
// deflated and padded, bound to what it is and whose. Only symmetric cryptography is used, so there is no public-key
// step a quantum computer could break (docs/internals/encryption.md).
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";

import { concat, fromUtf8, primitives, randomBytes, utf8 } from "./primitives.ts";
import type { Bytes } from "./primitives.ts";

const FORMAT = 1;
const NONCE = 12;
const TAG = 16;
/** No account comes near this; a made-up entry must not fill the memory. */
const MAX_OPENED = 512 << 20;

/** A key of its own for each purpose, so that no key seals two kinds of thing. */
export const derive = (key: Bytes, purpose: string, length = 32): Bytes =>
  new Uint8Array(hkdf(sha256, key, undefined, utf8(`aqmoney/1/${purpose}`), length));

/** What a sealed thing is and whose. It opens only where the same is said of it. */
export type Context = readonly [what: string, ...of: ReadonlyArray<string | number | boolean>];

const contextBytes = (context: Context) => utf8(JSON.stringify(["aqmoney/1", ...context]));

/** The key does not fit, or the data was changed, swapped or cut. */
export class Unreadable extends Error {
  constructor(context: Context, cause?: unknown) {
    super(`Sealed data cannot be opened: ${context[0]}`, { cause });
    this.name = "Unreadable";
  }
}

/**
 * The size data of `length` is padded to, so that a sealed size says little of what is in it: at least 1 KiB, then
 * Padmé (at most 12% more, and only the order of magnitude shows).
 */
export function paddedSize(length: number): number {
  const size = Math.max(length, 1024);
  const exponent = Math.floor(Math.log2(size));
  const step = 2 ** (exponent - Math.floor(Math.log2(exponent)) - 1);
  return Math.ceil(size / step) * step;
}

export async function seal(key: Bytes, data: Bytes, context: Context): Promise<Bytes> {
  const packed = await primitives().deflate(data);
  const padded = new Uint8Array(paddedSize(4 + packed.length));
  new DataView(padded.buffer).setUint32(0, packed.length);
  padded.set(packed, 4);
  const nonce = randomBytes(NONCE);
  const sealed = await primitives().encrypt(key, nonce, padded, contextBytes(context));
  return concat(Uint8Array.of(FORMAT), nonce, sealed);
}

export async function open(key: Bytes, sealed: Uint8Array, context: Context): Promise<Bytes> {
  if (sealed[0] !== FORMAT || sealed.length < 1 + NONCE + TAG) {
    throw new Unreadable(context);
  }
  try {
    const padded = await primitives().decrypt(
      key,
      new Uint8Array(sealed.subarray(1, 1 + NONCE)),
      new Uint8Array(sealed.subarray(1 + NONCE)),
      contextBytes(context),
    );
    const length = new DataView(padded.buffer, padded.byteOffset).getUint32(0);
    return await primitives().inflate(new Uint8Array(padded.subarray(4, 4 + length)), MAX_OPENED);
  } catch (error) {
    throw new Unreadable(context, error);
  }
}

export const sealJson = (key: Bytes, value: unknown, context: Context): Promise<Bytes> =>
  seal(key, utf8(JSON.stringify(value)), context);

/** What was sealed as JSON, as `read` makes of it; undefined from `read` is not what was sealed there. */
export async function openJson<T>(
  key: Bytes,
  sealed: Uint8Array,
  context: Context,
  read: (value: unknown) => T | undefined,
): Promise<T> {
  const value = read(JSON.parse(fromUtf8(await open(key, sealed, context))));
  if (value === undefined) {
    throw new Unreadable(context);
  }
  return value;
}
