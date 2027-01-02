// Face ID and Touch ID for the app lock: a random 32-byte secret kept in a Keychain item that requires the current
// biometric enrolment (`biometryCurrentSet`) and never leaves this device.
import { randomUUID } from "expo-crypto";
import {
  WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  canUseBiometricAuthentication,
  deleteItemAsync,
  getItemAsync,
  setItemAsync,
} from "expo-secure-store";
import type { SecureStoreOptions } from "expo-secure-store";
import { z } from "zod/mini";

import type { Biometrics } from "@aqmoney/core/shared/lock/device-lock.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { fromBase64, randomBytes, toBase64 } from "@aqmoney/engine/vault/primitives.ts";

import { nativeCrypto } from "./primitives.ts";
import type { BiometryType } from "./primitives.ts";

const BIOMETRIC_KEYCHAIN: SecureStoreOptions = {
  // Separate service from database-key so authenticated items never collide with non-authenticated ones.
  keychainService: "app.aqmoney.lock",
  keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  requireAuthentication: true,
};

const keptSchema = z.string().check(z.minLength(1));

export function biometryType(): BiometryType {
  return nativeCrypto()?.biometryType() ?? "none";
}

export function biometryName(): string | null {
  switch (biometryType()) {
    case "faceID":
      return "Face ID";
    case "touchID":
      return "Touch ID";
    case "opticID":
      return "Optic ID";
    case "none":
      return null;
  }
}

export function biometricUnlockLabel(): string {
  const name = biometryName();
  return name ? m.lock_with({ name }) : m.lock_with_device();
}

export function biometricAlsoLabel(): string {
  const name = biometryName();
  return name ? m.lock_also({ name }) : m.lock_also_device();
}

export const phoneBiometrics: Biometrics = {
  available: async () => canUseBiometricAuthentication(),
  async enrol() {
    const id = randomUUID();
    const secret = randomBytes(32);
    const reason = biometricUnlockLabel();
    const options: SecureStoreOptions = {
      ...BIOMETRIC_KEYCHAIN,
      authenticationPrompt: reason,
    };
    await setItemAsync(id, toBase64(secret), options);
    // On iOS, SecItemAdd does not prompt for Face ID or permission; reading it back verifies enrolment right away.
    try {
      const verified = await (nativeCrypto()?.verifyBiometricsOnSimulator(reason) ??
        Promise.resolve(true));
      if (!verified) {
        throw new Error("Biometric authentication cancelled");
      }
      const check = await getItemAsync(id, options);
      if (check === null) {
        await deleteItemAsync(id, BIOMETRIC_KEYCHAIN).catch(() => {});
        throw new Error("Biometric secret could not be verified");
      }
    } catch (error) {
      await deleteItemAsync(id, BIOMETRIC_KEYCHAIN).catch(() => {});
      throw error;
    }
    return { kept: id, secret };
  },
  async ask(kept) {
    const parsed = keptSchema.safeParse(kept);
    if (!parsed.success) {
      return undefined;
    }
    try {
      const reason = biometricUnlockLabel();
      const verified = await (nativeCrypto()?.verifyBiometricsOnSimulator(reason) ??
        Promise.resolve(true));
      if (!verified) {
        return undefined;
      }
      const stored = await getItemAsync(parsed.data, {
        ...BIOMETRIC_KEYCHAIN,
        authenticationPrompt: reason,
      });
      if (stored === null) {
        return undefined;
      }
      const bytes = fromBase64(stored);
      return bytes.length === 32 ? bytes : undefined;
    } catch {
      // Cancelled prompt, failed match, or invalidated biometric set: fall back to the password.
      return undefined;
    }
  },
  async forget(kept) {
    const parsed = keptSchema.safeParse(kept);
    if (!parsed.success) {
      return;
    }
    await deleteItemAsync(parsed.data, BIOMETRIC_KEYCHAIN).catch(() => {});
  },
};
