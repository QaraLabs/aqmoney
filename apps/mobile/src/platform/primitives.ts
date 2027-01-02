// Sealing primitives for Hermes, which has neither WebCrypto AES-GCM nor CompressionStream.
// AES-256-GCM and SHA-256 go through expo-crypto; raw DEFLATE/inflate and PBKDF2-HMAC-SHA256
// run off the main thread in native/DeviceLockModule.swift.
import { requireOptionalNativeModule } from "expo";
import {
  AESEncryptionKey,
  AESSealedData,
  CryptoDigestAlgorithm,
  aesDecryptAsync,
  aesEncryptAsync,
  digest,
} from "expo-crypto";

import { setPrimitives } from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes, Primitives } from "@aqmoney/engine/vault/primitives.ts";

export type BiometryType = "faceID" | "touchID" | "opticID" | "none";

export interface NativeCryptoModule {
  deflate(data: Uint8Array): Promise<Uint8Array>;
  inflate(data: Uint8Array, limit: number): Promise<Uint8Array>;
  stretch(password: Uint8Array, salt: Uint8Array): Promise<Uint8Array>;
  biometryType(): BiometryType;
  /** The secret behind Face ID or Touch ID, which the phone's passcode opens too. */
  keepSecret(id: string, secret: Uint8Array): Promise<void>;
  /** Asks who is there. Null when it was not the reader. */
  readSecret(id: string, reason: string): Promise<Uint8Array | null>;
  forgetSecret(id: string): Promise<void>;
  addListener(event: "activity", listener: () => void): { remove(): void };
}

export const nativeCrypto = () => requireOptionalNativeModule<NativeCryptoModule>("AqMoneyCrypto");

export const requireCrypto = (): NativeCryptoModule => {
  const mod = nativeCrypto();
  if (!mod) {
    throw new Error("AqMoneyCrypto native module is unavailable");
  }
  return mod;
};

const asBytes = (bytes: Uint8Array): Bytes => new Uint8Array(bytes);

const TAG_LENGTH = 16;

export const phonePrimitives: Primitives = {
  async encrypt(key, nonce, data, context) {
    const aesKey = await AESEncryptionKey.import(key);
    const sealed = await aesEncryptAsync(data, aesKey, {
      nonce: { bytes: nonce },
      additionalData: context,
    });
    return asBytes(await sealed.ciphertext({ includeTag: true }));
  },
  async decrypt(key, nonce, sealed, context) {
    const aesKey = await AESEncryptionKey.import(key);
    const box = AESSealedData.fromParts(nonce, sealed, TAG_LENGTH);
    return asBytes(await aesDecryptAsync(box, aesKey, { additionalData: context }));
  },
  async sha256(data) {
    return new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, data));
  },
  async deflate(data) {
    return asBytes(await requireCrypto().deflate(data));
  },
  async inflate(data, limit) {
    return asBytes(await requireCrypto().inflate(data, limit));
  },
  async stretch(password, salt) {
    return asBytes(await requireCrypto().stretch(password, salt));
  },
};

export function installPrimitives(): void {
  setPrimitives(phonePrimitives);
}
