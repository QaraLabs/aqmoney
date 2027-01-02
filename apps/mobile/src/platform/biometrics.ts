// Face ID and Touch ID for the app lock: a random 32-byte secret in a Keychain item that a face, a finger or the phone's
// passcode opens, and that never leaves this device (native/DeviceLockModule.swift).
import { randomUUID } from "expo-crypto";
import { canUseBiometricAuthentication } from "expo-secure-store";
import { z } from "zod/mini";

import type { Biometrics } from "@aqmoney/core/shared/lock/device-lock.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { randomBytes } from "@aqmoney/engine/vault/primitives.ts";

import { nativeCrypto, requireCrypto } from "./primitives.ts";
import type { BiometryType } from "./primitives.ts";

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

export function biometricProtectTitle(): string {
  const name = biometryName();
  return name ? m.protect_title({ name }) : m.protect_title_device();
}

export function biometricProtectLabel(): string {
  const name = biometryName();
  return name ? m.protect_turn_on({ name }) : m.protect_turn_on_device();
}

const read = async (id: string) => {
  const secret = await requireCrypto().readSecret(id, biometricUnlockLabel());
  return secret?.length === 32 ? new Uint8Array(secret) : undefined;
};

export const phoneBiometrics: Biometrics = {
  available: async () => canUseBiometricAuthentication(),
  async enrol() {
    const kept = randomUUID();
    const secret = randomBytes(32);
    await requireCrypto().keepSecret(kept, secret);
    // keeping it asks nobody: reading it back shows at once that the reader can open it
    if (!(await read(kept))) {
      await requireCrypto().forgetSecret(kept);
      throw new Error("It was not the reader");
    }
    return { kept, secret };
  },
  async ask(kept) {
    const id = keptSchema.safeParse(kept).data;
    return id === undefined ? undefined : read(id);
  },
  async forget(kept) {
    const id = keptSchema.safeParse(kept).data;
    if (id !== undefined) {
      await requireCrypto().forgetSecret(id);
    }
  },
};
