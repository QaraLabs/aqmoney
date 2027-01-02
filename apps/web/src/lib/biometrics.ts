import { randomBytes, toBase64 } from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";
import { z } from "zod/mini";

import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";
import type { Biometrics } from "@aqmoney/core/shared/lock/device-lock.ts";

// Platform passkey unlock (Touch ID, Face ID, Windows Hello, or device PIN per WebAuthn userVerification: "required").
// No server hears of it: its PRF extension turns a salt into the same 32 bytes once the platform verifies the user.
// Whether the passkey syncs across the reader's own devices depends on the browser/OS password manager.

const keptSchema = z.object({
  /** The passkey's id and the salt, which are no secrets. IndexedDB keeps bytes as they are. */
  id: z.custom<Bytes>((value) => ArrayBuffer.isView(value)),
  salt: z.custom<Bytes>((value) => ArrayBuffer.isView(value)),
});
type Kept = z.infer<typeof keptSchema>;

const MINUTE = 60_000;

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

const isPasskey = (credential: Credential | null): credential is PublicKeyCredential =>
  credential?.type === "public-key";

/** What the passkey makes of the salt; undefined where the browser or the device has no PRF. */
function secretOf(passkey: PublicKeyCredential): Bytes | undefined {
  const first = passkey.getClientExtensionResults().prf?.results?.first;
  if (!first) {
    return undefined;
  }
  return ArrayBuffer.isView(first)
    ? Uint8Array.from(new Uint8Array(first.buffer, first.byteOffset, first.byteLength))
    : new Uint8Array(first);
}

const askFor = (salt: Bytes) => ({ prf: { eval: { first: salt } } });

async function secretWith({ id, salt }: Kept): Promise<Bytes | undefined> {
  const passkey = await navigator.credentials.get({
    publicKey: {
      // no server checks the answer: what counts is the secret that comes with it
      challenge: randomBytes(32),
      allowCredentials: [{ type: "public-key", id, transports: ["internal"] }],
      userVerification: "required",
      extensions: askFor(salt),
      timeout: MINUTE,
    },
  });
  return isPasskey(passkey) ? secretOf(passkey) : undefined;
}

/** Tells the browser that the passkey opens nothing now, so it may take it out of the reader's list. */
async function forget({ id }: Kept): Promise<void> {
  if ("signalUnknownCredential" in PublicKeyCredential) {
    await PublicKeyCredential.signalUnknownCredential({
      rpId: location.hostname,
      credentialId: toBase64(id),
    });
  }
}

export const biometrics: Biometrics = {
  available: async () => {
    if (typeof PublicKeyCredential === "undefined") {
      return false;
    }
    // a browser too old to say what it can do shows it when the passkey is made
    const abilities =
      "getClientCapabilities" in PublicKeyCredential
        ? await PublicKeyCredential.getClientCapabilities()
        : undefined;
    return (
      abilities?.["extension:prf"] !== false &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  },

  enrol: async () => {
    const salt = randomBytes(32);
    const day = new Date().toLocaleDateString(getLocale(), { dateStyle: "medium" });
    const made = await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(32),
        rp: { id: location.hostname, name: m.app_name() },
        // the name tells this one from another device's in the reader's list of passkeys
        user: { id: randomBytes(16), name: `${m.app_name()}, ${day}`, displayName: m.app_name() },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          residentKey: "required",
          userVerification: "required",
        },
        extensions: askFor(salt),
        timeout: MINUTE,
      },
    });
    if (!isPasskey(made)) {
      throw new Error("No passkey was made");
    }
    const kept = { id: new Uint8Array(made.rawId), salt };
    // some browsers give the secret only when the passkey is used
    const secret = secretOf(made) ?? (await secretWith(kept));
    if (!secret) {
      await forget(kept);
      throw new Error("The passkeys of this browser have no PRF");
    }
    return { kept, secret };
  },

  // turned away, timed out or gone: the password is there for all of them
  ask: async (kept) => secretWith(keptSchema.parse(kept)).catch(() => undefined),

  forget: async (kept) => forget(keptSchema.parse(kept)),
};
