import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

import {
  SECURITY_HEADERS,
  applyShellCspToHeaders,
  buildContentSecurityPolicy,
  extractInlineScripts,
  extractWildcardCsp,
  inlineScriptHashes,
  parseScriptSrc,
  verifyShellHeaders,
} from "#/lib/csp.ts";

const webRoot = fileURLToPath(new URL("../..", import.meta.url));
const publicHeadersPath = `${webRoot}/public/_headers`;
const builtShellPath = `${webRoot}/dist/client/app-shell.html`;
const builtIndexPath = `${webRoot}/dist/client/index.html`;
const builtHeadersPath = `${webRoot}/dist/client/_headers`;

describe("csp", () => {
  it("extracts inline scripts and ignores external, empty and commented ones", () => {
    const html = [
      "<!doctype html><html><head>",
      "<!-- <script>alert('commented')</script> -->",
      `<script data-note="a>b">console.log("first");</script>`,
      `<script type="module" src="/assets/index.js"></script>`,
      `<script></script>`,
      `<script data-tsr-stream-part="">window.__boot=1;</script>`,
      `<script type="text/javascript">window.__second=2;</script>`,
      "</head><body></body></html>",
    ].join("");

    expect(extractInlineScripts(html)).toEqual([
      'console.log("first");',
      "window.__boot=1;",
      "window.__second=2;",
    ]);
  });

  it("computes deduplicated SHA-256 CSP hashes and omits unsafe-inline for scripts", async () => {
    const html =
      "<html><head><script>a()</script><script>b()</script><script>a()</script></head></html>";
    const hashes = await inlineScriptHashes(html);
    expect(hashes).toHaveLength(2);
    for (const hash of hashes) {
      expect(hash).toMatch(/^'sha256-[A-Za-z0-9+/]+={0,2}'$/);
    }

    const csp = buildContentSecurityPolicy(hashes);
    const scriptSrc = parseScriptSrc(csp);
    expect(scriptSrc).toEqual(["'self'", ...hashes]);
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("connect-src 'self' https: http://localhost:* http://127.0.0.1:*");
  });

  it("keeps public/_headers in step with SECURITY_HEADERS and without unsafe-inline for scripts", () => {
    const headersFile = readFileSync(publicHeadersPath, "utf8");
    const csp = extractWildcardCsp(headersFile);
    expect(csp).toBe(buildContentSecurityPolicy());
    expect(parseScriptSrc(csp ?? "")).not.toContain("'unsafe-inline'");

    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(headersFile).toContain(`  ${name}: ${value}`);
    }
  });

  it("fails verification when a shell inline script hash is missing or script-src allows unsafe-inline", async () => {
    const template = readFileSync(publicHeadersPath, "utf8");
    const shell =
      '<!doctype html><html><head><script>boot()</script><script src="/assets/a.js"></script></head><body><script>hydrate()</script></body></html>';
    const hashes = await inlineScriptHashes(shell);
    const validHeaders = applyShellCspToHeaders(template, hashes);

    await expect(verifyShellHeaders(shell, validHeaders)).resolves.toBeUndefined();

    // Removing one hash must fail verification.
    const incompleteHeaders = applyShellCspToHeaders(template, hashes.slice(0, 1));
    await expect(verifyShellHeaders(shell, incompleteHeaders)).rejects.toThrow(
      /Missing inline script hash/,
    );

    // Adding an unhashed inline script to the shell must fail verification.
    const tamperedShell = shell.replace("</body>", "<script>evil()</script></body>");
    await expect(verifyShellHeaders(tamperedShell, validHeaders)).rejects.toThrow(
      /Missing inline script hash/,
    );

    // Allowing 'unsafe-inline' in script-src must fail both generation and verification.
    expect(() => applyShellCspToHeaders(template, ["'unsafe-inline'"])).toThrow(/unsafe-inline/i);
    const unsafeHeaders = validHeaders.replace(
      "script-src 'self'",
      "script-src 'self' 'unsafe-inline'",
    );
    await expect(verifyShellHeaders(shell, unsafeHeaders)).rejects.toThrow(/unsafe-inline/i);
  });

  it.runIf(existsSync(builtShellPath) && existsSync(builtHeadersPath))(
    "built shell inline scripts are all hashed in built _headers and omit unsafe-inline",
    async () => {
      const builtShell = readFileSync(builtShellPath, "utf8");
      const builtHeaders = readFileSync(builtHeadersPath, "utf8");

      const hashes = await inlineScriptHashes(builtShell);
      expect(hashes.length).toBeGreaterThan(0);

      await expect(verifyShellHeaders(builtShell, builtHeaders)).resolves.toBeUndefined();

      if (existsSync(builtIndexPath)) {
        const builtIndex = readFileSync(builtIndexPath, "utf8");
        await expect(verifyShellHeaders(builtIndex, builtHeaders)).resolves.toBeUndefined();
      }
    },
  );
});
