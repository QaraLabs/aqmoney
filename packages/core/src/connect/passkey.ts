// Signing in with a passkey (docs/internals/encryption.md). It makes a secret that no server hears of, and that secret
// opens the account key, on a device that does not have the key.
import { toBase64, utf8 } from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";

import { AqMoneyError, refusalOf } from "#/shared/api/aqmoney/account.ts";
import type { SignIn } from "#/shared/api/zenmoney/storage.ts";

/** What a passkey is asked with, on every device the same. Another one would end every passkey there is. */
export const PASSKEY_SALT: Bytes = utf8("aqmoney/1/sign-in");

/** The sign-in that `secret`, made by a passkey, opens on `server`. */
export async function passkeySignIn(secret: Bytes, server: string): Promise<Required<SignIn>> {
  const { keyOfPasskey } = await import("#/shared/api/aqmoney/engine.ts");
  try {
    return { server, token: toBase64(await keyOfPasskey(server, secret)) };
  } catch (error) {
    const refusal = refusalOf(error);
    // one that was removed, or that only unlocks the app on one device
    throw refusal?.code === "unauthorized"
      ? new AqMoneyError("unknown_passkey")
      : (refusal ?? error);
  }
}
