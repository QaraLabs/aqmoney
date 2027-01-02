// The account key as the reader sees and keeps it. It is the whole sign-in to an AqMoney account and the only way to its
// data (docs/internals/encryption.md), so an account on their own server names that server as well.
import { newAccountKey, readAccountKey, showAccountKey } from "@aqmoney/engine/vault/accountKey.ts";
import { toBase64 } from "@aqmoney/engine/vault/primitives.ts";

import { AQMONEY_SERVER, parseServerAddress } from "#/shared/api/aqmoney/server-address.ts";
import type { SignIn } from "#/shared/api/zenmoney/storage.ts";

const WEB_APP = "https://aqmoney.app";

/** `XXXX-XXXX-…`, and for a server other than ours `XXXX-XXXX-…@money.example.com`. */
export function keyText(key: Uint8Array, server: string): string {
  const shown = showAccountKey(key);
  return server === AQMONEY_SERVER ? shown : `${shown}@${server.replace(/^https:\/\//, "")}`;
}

/**
 * A link to the web app at `app` that signs in with the key `text`. It is what the key's QR code says, so that any camera
 * opens the account. A browser sends nothing of what is after the # to a server.
 */
export const keyLink = (text: string, app = WEB_APP): string => `${app}/connect#${text}`;

/**
 * What the reader typed, pasted or scanned, a link of `keyLink` among it; undefined when it is no key. Without an address
 * in it, `server` is meant.
 */
export function readSignIn(text: string, server = AQMONEY_SERVER): Required<SignIn> | undefined {
  const [, linked = text] = /^\s*https?:\/\/[^#]*#(.*)$/s.exec(text) ?? [];
  const [, shown = linked, address] = /^([^@]*)@(.*)$/s.exec(linked.replace("%40", "@")) ?? [];
  const key = readAccountKey(shown);
  const at = address === undefined ? server : parseServerAddress(address);
  return key && at !== undefined ? { token: toBase64(key), server: at } : undefined;
}

/** A new account key: the sign-in it is, and the text the reader keeps. */
export interface NewKey {
  readonly signIn: Required<SignIn>;
  readonly text: string;
}

export function makeKey(server = AQMONEY_SERVER): NewKey {
  const key = newAccountKey();
  return { signIn: { token: toBase64(key), server }, text: keyText(key, server) };
}
