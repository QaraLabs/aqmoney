import { randomBytes, toBase64 } from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";

import { PASSKEY_SALT, passkeySignIn } from "@aqmoney/core/connect/passkey.ts";
import { isoDate } from "@aqmoney/core/lib/month.ts";
import { AqMoneyError } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { reachServer } from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import type { NewPasskey, SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";
import type { Enrolled } from "@aqmoney/core/shared/lock/device-lock.ts";

// Passkeys, for the secret that their PRF extension makes: the same 32 bytes out of the same salt, each time the device or
// the password manager has verified the reader. No server checks an answer, so the challenges here mean nothing.

export interface Passkey {
  /** The credential's id, which is no secret. */
  readonly id: Bytes;
  readonly secret: Bytes;
  /** It is in this device or its password manager, not in a phone or a key beside it. */
  readonly here: boolean;
}

const MINUTE = 60_000;

const isPasskey = (credential: Credential | null): credential is PublicKeyCredential =>
  credential?.type === "public-key";

const askFor = (salt: Bytes) => ({ prf: { eval: { first: salt } } });

/** Null when the reader turned the browser's question away, when it timed out, or when they have no passkey. */
function noPasskey(error: unknown): null {
  if (!(error instanceof DOMException)) {
    throw error;
  }
  if (error.name === "NotAllowedError") {
    return null;
  }
  throw new AqMoneyError(
    error.name === "InvalidStateError" ? "passkey_exists" : "unsupported_passkey",
  );
}

const placeOf = (passkey: PublicKeyCredential) => ({
  id: new Uint8Array(passkey.rawId),
  // one that does not say may be in a phone, and this device would ask for it in vain
  here: passkey.authenticatorAttachment === "platform",
});

/** What the passkey makes of the salt; undefined where the browser or the password manager has no PRF. */
function secretOf(passkey: PublicKeyCredential): Bytes | undefined {
  const first = passkey.getClientExtensionResults().prf?.results?.first;
  if (!first) {
    return undefined;
  }
  return ArrayBuffer.isView(first)
    ? Uint8Array.from(new Uint8Array(first.buffer, first.byteOffset, first.byteLength))
    : new Uint8Array(first);
}

/** False where the browser has no passkeys, or says that they have no PRF. An older one shows it when one is made. */
export async function passkeysWork(): Promise<boolean> {
  if (typeof PublicKeyCredential === "undefined") {
    return false;
  }
  const abilities =
    "getClientCapabilities" in PublicKeyCredential
      ? await PublicKeyCredential.getClientCapabilities()
      : undefined;
  return abilities?.["extension:prf"] !== false;
}

/**
 * Asks for a passkey and gives what it makes of `salt`: for `one`, or any of this site that the reader picks. Undefined
 * when they picked none.
 */
export async function askPasskey(
  salt: Bytes,
  one?: Pick<Passkey, "id" | "here">,
): Promise<Passkey | undefined> {
  const passkey = await navigator.credentials
    .get({
      publicKey: {
        challenge: randomBytes(32),
        ...(one && {
          allowCredentials: [
            { type: "public-key", id: one.id, ...(one.here && { transports: ["internal"] }) },
          ],
        }),
        userVerification: "required",
        extensions: askFor(salt),
        timeout: MINUTE,
      },
    })
    .catch(noPasskey);
  if (!isPasskey(passkey)) {
    return undefined;
  }
  const secret = secretOf(passkey);
  if (!secret) {
    throw new AqMoneyError("unsupported_passkey");
  }
  return { ...placeOf(passkey), secret };
}

/**
 * Makes a passkey, and what it makes of `salt`. Its name tells it from the others of this site in the reader's password
 * manager. Undefined when the reader turned it away.
 */
export async function makePasskey({
  name,
  salt,
  platform = false,
  besides = [],
}: {
  name: (input: { day: string }) => string;
  salt: Bytes;
  /** In this device alone, as what unlocks it. */
  platform?: boolean;
  /** Ids of passkeys for the same: a password manager that has one of them makes no other. */
  besides?: ReadonlyArray<Bytes>;
}): Promise<Passkey | undefined> {
  const day = new Date().toLocaleDateString(getLocale(), { dateStyle: "medium" });
  const made = await navigator.credentials
    .create({
      publicKey: {
        challenge: randomBytes(32),
        rp: { id: location.hostname, name: m.app_name() },
        user: { id: randomBytes(16), name: name({ day }), displayName: m.app_name() },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        excludeCredentials: besides.map((id) => ({ type: "public-key", id })),
        authenticatorSelection: {
          ...(platform && { authenticatorAttachment: "platform" }),
          residentKey: "required",
          userVerification: "required",
        },
        extensions: askFor(salt),
        timeout: MINUTE,
      },
    })
    .catch(noPasskey);
  if (!isPasskey(made)) {
    return undefined;
  }
  const one = placeOf(made);
  let secret: Bytes | undefined;
  try {
    // some browsers give the secret only when the passkey is used
    secret = secretOf(made) ?? (await askPasskey(salt, one))?.secret;
  } finally {
    if (!secret) {
      await forgetPasskey(one.id);
    }
  }
  return secret && { ...one, secret };
}

/** Tells the browser that the passkey opens nothing now, so it may take it out of the reader's list. */
export async function forgetPasskey(id: Bytes): Promise<void> {
  if ("signalUnknownCredential" in PublicKeyCredential) {
    const gone = { rpId: location.hostname, credentialId: toBase64(id) };
    // one that stays in the list does no harm
    await PublicKeyCredential.signalUnknownCredential(gone).catch(() => {});
  }
}

/** What the reader calls this device; empty when the browser does not say. */
function deviceName(): string {
  const { maxTouchPoints, userAgent } = navigator;
  const name = ["iPhone", "iPad", "Android", "Macintosh", "Windows", "Linux"].find((system) =>
    userAgent.includes(system),
  );
  // an iPad says it is a Mac, which has no touch screen
  return name === "Macintosh" ? (maxTouchPoints > 0 ? "iPad" : "Mac") : (name ?? "");
}

/** What opens the app on this device with the passkey that opens the account; see lib/biometrics.ts. */
const lockOf = ({ id, secret }: Passkey): Enrolled => ({
  kept: { id, salt: PASSKEY_SALT, account: true },
  secret,
});

/**
 * Makes a passkey that opens the account key on another device, once the account has it (`useAddPasskey`), and the app on
 * this one (`lock`). Undefined when the reader turned it away.
 */
export async function makeAccountPasskey(
  options: Pick<Parameters<typeof makePasskey>[0], "platform" | "besides"> = {},
): Promise<(NewPasskey & { id: Bytes; lock: Enrolled }) | undefined> {
  const made = await makePasskey({ ...options, name: m.passkey_name_account, salt: PASSKEY_SALT });
  if (!made) {
    return undefined;
  }
  const { here, id, secret } = made;
  const device = here ? deviceName() : "";
  const about = { credential: toBase64(id), device, made: isoDate(new Date()) };
  return { id, secret, about, lock: lockOf(made) };
}

/**
 * The sign-in to the account that a passkey opens on `server`, and what opens the app with it from then on where the
 * passkey is in this device. Undefined when the reader picked none.
 */
export async function byPasskey(
  server: string,
): Promise<{ signIn: Required<SignIn>; lock?: Enrolled } | undefined> {
  // first: a browser may ask for one only right after the press
  const passkey = await askPasskey(PASSKEY_SALT);
  if (!passkey) {
    return undefined;
  }
  await reachServer(server);
  const signIn = await passkeySignIn(passkey.secret, server);
  return { signIn, ...(passkey.here && { lock: lockOf(passkey) }) };
}
