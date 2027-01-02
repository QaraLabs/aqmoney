// Content-Security-Policy and static security headers shared by the build (vite.config.ts, which
// writes dist/client/_headers) and the Cloudflare Worker (src/server.ts, src/server-routing.ts).
// Keeping the base policy and inline-script hashing in one module keeps static asset headers and
// Worker responses in step, with no `'unsafe-inline'` in `script-src` in production.

const encoder = new TextEncoder();

export const SECURITY_HEADERS = {
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
} as const;

export function buildContentSecurityPolicy(scriptSources: ReadonlyArray<string> = []): string {
  const scriptSrc = ["'self'", ...scriptSources].join(" ");
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://www.google.com https://*.gstatic.com",
    "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
    "frame-src https://consumer.oofd.kz https://consumer.wofd.kz https://cabinet.wofd.kz https://consumer.kofd.kz https://cabinet.kofd.kz",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

// Comments are skipped, and an attribute's quoted value may hold `>`.
const SCRIPT_OR_COMMENT =
  /<!--[\s\S]*?-->|<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script(?:\s[^>]*)?>/gi;

/** The text of every inline `<script>` in `html`. One that only holds data costs a hash nobody needs. */
export function extractInlineScripts(html: string): Array<string> {
  return [...html.matchAll(SCRIPT_OR_COMMENT)].flatMap(([, attributes, body]) => {
    // a comment has neither, and a browser hashes the text with its line ends normalized
    const inline = attributes !== undefined && !/(^|\s)src\s*=/i.test(attributes);
    return inline && body ? [body.replaceAll(/\r\n?/g, "\n")] : [];
  });
}

async function sha256Source(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return `'sha256-${btoa(binary)}'`;
}

/** Returns deduplicated CSP `'sha256-...'` tokens for every executable inline script in `html`. */
export async function inlineScriptHashes(html: string): Promise<Array<string>> {
  const hashes = new Set<string>();
  for (const script of extractInlineScripts(html)) {
    hashes.add(await sha256Source(script));
  }
  return [...hashes];
}

/** Extracts the tokens of the `script-src` directive from a Content-Security-Policy string. */
export function parseScriptSrc(csp: string): Array<string> {
  for (const directive of csp.split(";")) {
    const tokens = directive.trim().split(/\s+/).filter(Boolean);
    if (tokens[0]?.toLowerCase() === "script-src") {
      return tokens.slice(1);
    }
  }
  return [];
}

/** Reads the `Content-Security-Policy` value under the `/*` rule in a Cloudflare `_headers` file. */
export function extractWildcardCsp(headersFile: string): string | undefined {
  let inWildcard = false;
  for (const rawLine of headersFile.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) {
      continue;
    }
    if (!/^\s/.test(rawLine)) {
      inWildcard = line === "/*";
      continue;
    }
    if (inWildcard) {
      const match = /^Content-Security-Policy:\s*(.+)$/i.exec(line);
      if (match?.[1]) {
        return match[1].trim();
      }
    }
  }
  return undefined;
}

/**
 * Rewrites the `/*` rule's `Content-Security-Policy` line in `public/_headers` with the given
 * inline-script `'sha256-...'` hashes. Throws if the header line is missing or if `'unsafe-inline'`
 * is passed.
 */
export function applyShellCspToHeaders(
  headersFile: string,
  scriptHashes: ReadonlyArray<string>,
): string {
  if (scriptHashes.some((token) => token.toLowerCase() === "'unsafe-inline'")) {
    throw new Error("Refusing to write 'unsafe-inline' into static shell script-src");
  }
  const policy = buildContentSecurityPolicy(scriptHashes);
  const lines = headersFile.split("\n");
  let inWildcard = false;
  let replaced = false;
  const updated = lines.map((line) => {
    const trimmed = line.trim();
    if (trimmed !== "" && !trimmed.startsWith("#") && !/^\s/.test(line)) {
      inWildcard = trimmed === "/*";
      return line;
    }
    if (inWildcard && /^\s+Content-Security-Policy:/i.test(line)) {
      replaced = true;
      return `  Content-Security-Policy: ${policy}`;
    }
    return line;
  });
  if (!replaced) {
    throw new Error("Could not find /* Content-Security-Policy rule in _headers");
  }
  return updated.join("\n");
}

/**
 * Verifies that every inline script in `shellHtml` is allowed by hash in `headersFile`'s `/*`
 * `script-src` directive and that `script-src` does not contain `'unsafe-inline'`.
 */
export async function verifyShellHeaders(shellHtml: string, headersFile: string): Promise<void> {
  const csp = extractWildcardCsp(headersFile);
  if (!csp) {
    throw new Error("Missing /* Content-Security-Policy header in _headers");
  }
  const scriptSrc = parseScriptSrc(csp);
  if (scriptSrc.some((token) => token.toLowerCase() === "'unsafe-inline'")) {
    throw new Error("Static _headers script-src must not contain 'unsafe-inline'");
  }
  const allowed = new Set(scriptSrc);
  const required = await inlineScriptHashes(shellHtml);
  const missing = required.filter((hash) => !allowed.has(hash));
  if (missing.length > 0) {
    throw new Error(`Missing inline script hash(es) in _headers: ${missing.join(", ")}`);
  }
}
