import { randomBytes } from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";
import { z } from "zod/mini";

import { m } from "@aqmoney/core/shared/i18n/messages.js";
import type { Biometrics } from "@aqmoney/core/shared/lock/device-lock.ts";

import { askPasskey, forgetPasskey, makePasskey, passkeysWork } from "./passkey.ts";

// Unlocking this device with a passkey of its own (Touch ID, Face ID, Windows Hello, or the device's PIN). Whether the
// browser keeps it on the reader's other devices too is up to their password manager: without what this one keeps, it opens
// nothing.

const keptSchema = z.object({
  /** The passkey's id and the salt, which are no secrets. IndexedDB keeps bytes as they are. */
  id: z.custom<Bytes>((value) => ArrayBuffer.isView(value)),
  salt: z.custom<Bytes>((value) => ArrayBuffer.isView(value)),
});

/** The system names of it. Elsewhere there is no one name, and the messages say "a face or a finger". */
function systemName(): string | undefined {
  const { userAgent } = navigator;
  if (/iPhone/.test(userAgent)) {
    return "Face ID";
  }
  // an iPad says it is a Mac, and both have Touch ID
  if (/iPad|Macintosh/.test(userAgent)) {
    return "Touch ID";
  }
  return userAgent.includes("Windows") ? "Windows Hello" : undefined;
}

export function unlockLabel(): string {
  const name = systemName();
  return name ? m.lock_with({ name }) : m.lock_with_device();
}

export function alsoUnlockLabel(): string {
  const name = systemName();
  return name ? m.lock_also({ name }) : m.lock_also_device();
}

export const biometrics: Biometrics = {
  available: async () =>
    (await passkeysWork()) &&
    (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()),

  enrol: async () => {
    const salt = randomBytes(32);
    const made = await makePasskey({ name: m.passkey_name_lock, salt, platform: true });
    if (!made) {
      throw new Error("No passkey was made");
    }
    return { kept: { id: made.id, salt }, secret: made.secret };
  },

  // turned away, timed out or gone: the password is there for all of them
  ask: async (kept) => {
    const { id, salt } = keptSchema.parse(kept);
    return askPasskey(salt, { id, here: true }).catch(() => undefined);
  },

  forget: async (kept) => forgetPasskey(keptSchema.parse(kept).id),
};
