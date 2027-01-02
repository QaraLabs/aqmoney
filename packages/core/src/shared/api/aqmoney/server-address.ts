import { ownServer } from "#/lib/device-preferences.ts";

/** The AqMoney server we run. */
export const AQMONEY_SERVER = "https://api.aqmoney.app";

// The address a reader types for their own AqMoney server. What signs them in goes there, so it is https, except
// on this computer, and carries nothing but a host and an optional path.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
/** The key and the address have to fit a QR code that a camera reads. */
const MAX_LENGTH = 255;

/** `input` as the server's public URL, without a trailing slash; undefined when it is not one. */
export function parseServerAddress(input: string): string | undefined {
  const text = input.trim();
  if (text === "") {
    return undefined;
  }
  let url: URL;
  try {
    url = new URL(text.includes("://") ? text : `https://${text}`);
  } catch {
    return undefined;
  }
  const secure =
    url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
  if (!secure || url.username || url.password || url.search || url.hash) {
    return undefined;
  }
  const address = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  return address.length > MAX_LENGTH ? undefined : address;
}

/**
 * Whether the server answers this app. Its /health is one of its own routes, so it fails both for a server out of
 * reach and for one that does not list this app's origin (AQMONEY_WEB_ORIGINS).
 */
export async function serverAnswers(
  server: string,
  fetchFn: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<boolean> {
  try {
    const response = await fetchFn(`${server}/health`, { signal: AbortSignal.timeout(10_000) });
    return response.ok;
  } catch {
    return false;
  }
}

/** The reader's own server did not answer `reachServer`. */
export class UnreachableServerError extends Error {
  constructor() {
    super("The server did not answer");
    this.name = "UnreachableServerError";
  }
}

/**
 * Asks the reader's own server whether it answers, before what is done there, so that a typo in its address is told from
 * a wrong key; and remembers it for the next time. Ours is not asked.
 */
export async function reachServer(server: string): Promise<void> {
  if (server === AQMONEY_SERVER) {
    return;
  }
  if (!(await serverAnswers(server))) {
    throw new UnreachableServerError();
  }
  ownServer.set(server);
}
