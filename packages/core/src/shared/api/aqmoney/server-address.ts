// The address a reader types for their own AqMoney server. Passwords and finance data go there, so it is https, except
// on this computer, and carries nothing but a host and an optional path.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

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
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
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
