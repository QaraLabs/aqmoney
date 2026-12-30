// AES-256-GCM for saved setups: nonce || ciphertext || tag. The associated data
// binds a value to its row and column, so one sealed value cannot be put in place of another.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const nonceSize = 12;
const tagSize = 16;

export const seal = (key: Buffer, plain: string, associated: string): Buffer => {
  const nonce = randomBytes(nonceSize);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(associated));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([nonce, body, cipher.getAuthTag()]);
};

/** The sealed text; undefined when the key is another one or the value was changed or moved. */
export const open = (key: Buffer, sealed: Uint8Array, associated: string): string | undefined => {
  if (sealed.length < nonceSize + tagSize) {
    return undefined;
  }
  const bytes = Buffer.from(sealed.buffer, sealed.byteOffset, sealed.length);
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, nonceSize));
  decipher.setAAD(Buffer.from(associated));
  decipher.setAuthTag(bytes.subarray(bytes.length - tagSize));
  try {
    return Buffer.concat([
      decipher.update(bytes.subarray(nonceSize, bytes.length - tagSize)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return undefined;
  }
};
