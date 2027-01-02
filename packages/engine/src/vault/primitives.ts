import { scryptAsync } from "@noble/hashes/scrypt.js";

// What sealing needs from the device. Browsers, Workers and Node have it all built in; the phone app, whose engine has
// neither WebCrypto nor compression streams, puts its own in place before it opens anything.
export type Bytes = Uint8Array<ArrayBuffer>;

export interface Primitives {
  /** AES-256-GCM; the 16-byte tag follows the ciphertext. */
  encrypt(key: Bytes, nonce: Bytes, data: Bytes, context: Bytes): Promise<Bytes>;
  /** Rejects when the tag does not match. */
  decrypt(key: Bytes, nonce: Bytes, sealed: Bytes, context: Bytes): Promise<Bytes>;
  sha256(data: Bytes): Promise<Bytes>;
  /** Raw DEFLATE (RFC 1951), without the zlib header Apple's framework also leaves out. */
  deflate(data: Bytes): Promise<Bytes>;
  /** Rejects past `limit` bytes. */
  inflate(data: Bytes, limit: number): Promise<Bytes>;
  /** 32 bytes of a password, at the cost of 64 MB of memory and a fraction of a second for every guess. */
  stretch(password: Bytes, salt: Bytes): Promise<Bytes>;
}

/**
 * scrypt's cost (one of OWASP's equal choices for it). Twice the memory ends the page on an older phone. A change makes
 * every password set before it wrong: give the new cost a name of its own beside this one.
 */
export const SCRYPT = { N: 2 ** 16, r: 8, p: 2, dkLen: 32 } as const;

const aes = (key: Bytes, usage: "encrypt" | "decrypt") =>
  crypto.subtle.importKey("raw", key, "AES-GCM", false, [usage]);

const gcm = (nonce: Bytes, context: Bytes) => ({
  name: "AES-GCM",
  iv: nonce,
  additionalData: context,
});

async function piped(
  data: Bytes,
  through: ReadableWritablePair<Bytes, Bytes>,
  limit: number,
): Promise<Bytes> {
  const stream: ReadableStream<Bytes> = new Blob([data]).stream().pipeThrough(through);
  const reader = stream.getReader();
  const chunks: Array<Bytes> = [];
  let length = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    length += next.value.length;
    if (length > limit) {
      await reader.cancel();
      throw new RangeError("Too much data");
    }
    chunks.push(next.value);
  }
  return concat(...chunks);
}

const builtIn: Primitives = {
  encrypt: async (key, nonce, data, context) =>
    new Uint8Array(
      await crypto.subtle.encrypt(gcm(nonce, context), await aes(key, "encrypt"), data),
    ),
  decrypt: async (key, nonce, sealed, context) =>
    new Uint8Array(
      await crypto.subtle.decrypt(gcm(nonce, context), await aes(key, "decrypt"), sealed),
    ),
  sha256: async (data) => new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
  deflate: (data) => piped(data, new CompressionStream("deflate-raw"), Infinity),
  inflate: (data, limit) => piped(data, new DecompressionStream("deflate-raw"), limit),
  stretch: async (password, salt) => new Uint8Array(await scryptAsync(password, salt, SCRYPT)),
};

let current = builtIn;

/** The device's own, for a platform that lacks the built-in ones. */
export const setPrimitives = (own: Primitives): void => {
  current = own;
};

export const primitives = (): Primitives => current;

export function concat(...parts: ReadonlyArray<Uint8Array>): Bytes {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export const randomBytes = (length: number): Bytes =>
  crypto.getRandomValues(new Uint8Array(length));

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
export const utf8 = (text: string): Bytes => new Uint8Array(encoder.encode(text));
export const fromUtf8 = (bytes: Uint8Array): string => decoder.decode(bytes);

/** Base64url without padding. */
export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x80_00) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x80_00));
  }
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function fromBase64(text: string): Bytes {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
