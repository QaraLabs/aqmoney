// Routing for requests that reach the Cloudflare Worker (`src/server.ts`).
// Static files are served directly by Cloudflare Static Assets before the worker runs. Only `/`,
// `/api/*`, and requests that matched no static file reach here:
// - `/` and `/api/*` (and `/_shell` during build prerender) run the TanStack Start handler.
// - Missing files (`/assets/*`, paths with a file extension, or non-GET/HEAD requests) get a 404
//   with `Cache-Control: no-store`, so a missing hashed chunk is never answered with HTML or cached
//   under `/assets/*`'s immutable header.
// - App page routes (`/connect`, `/settings`, ...) receive the prerendered `/app-shell` from
//   the `ASSETS` binding with `Cache-Control: no-cache` and its own inline-script CSP hashes,
//   falling back to the handler in dev when no static shell exists yet.

import { clientMetadata } from "@aqmoney/core/shared/api/aqmoney/oauth.ts";

import { buildContentSecurityPolicy, inlineScriptHashes } from "#/lib/csp.ts";

export interface AssetsFetcher {
  fetch(request: Request | string | URL): Promise<Response>;
}

export interface ShellCspCache {
  value?: string;
}

const hasFileExtension = (pathname: string) => /\.[a-z0-9]+$/i.test(pathname);
const OAUTH_CLIENT_CACHE = "public, max-age=86400, s-maxage=86400";

function withHeaders(
  response: Response,
  securityHeaders: Readonly<Record<string, string>>,
  csp: string,
  cacheControl?: string,
): Response {
  const headers = new Headers(response.headers);
  if (cacheControl) {
    headers.set("Cache-Control", cacheControl);
  }
  for (const [name, value] of Object.entries(securityHeaders)) {
    headers.set(name, value);
  }
  headers.set("Content-Security-Policy", csp);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function withAppHeaders(
  response: Response,
  securityHeaders: Readonly<Record<string, string>>,
  defaultCsp: string,
  allowUnsafeInlineScripts: boolean,
): Promise<Response> {
  const existingCsp = response.headers.get("Content-Security-Policy");
  if (existingCsp) {
    return withHeaders(response, securityHeaders, existingCsp);
  }
  const contentType = response.headers.get("Content-Type") ?? "";
  if (!allowUnsafeInlineScripts && contentType.includes("text/html") && response.body !== null) {
    const body = await response.text();
    const csp = buildContentSecurityPolicy(await inlineScriptHashes(body));
    return withHeaders(
      new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      }),
      securityHeaders,
      csp,
    );
  }
  return withHeaders(response, securityHeaders, defaultCsp);
}

export async function handleWorkerRequest(
  request: Request,
  {
    assets,
    securityHeaders,
    allowUnsafeInlineScripts = false,
    shellCspCache,
    handleApp,
  }: {
    assets?: AssetsFetcher;
    securityHeaders: Readonly<Record<string, string>>;
    allowUnsafeInlineScripts?: boolean;
    shellCspCache?: ShellCspCache;
    handleApp: (request: Request) => Promise<Response>;
  },
): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const defaultCsp = buildContentSecurityPolicy(
    allowUnsafeInlineScripts ? ["'unsafe-inline'"] : [],
  );

  // Answer OAuth client metadata directly without invoking Paraglide or TanStack Start SSR.
  if (
    (pathname === "/api/oauth-client" || pathname === "/api/oauth-client/") &&
    (request.method === "GET" || request.method === "HEAD")
  ) {
    const body = request.method === "HEAD" ? null : JSON.stringify(clientMetadata(url.origin));
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": OAUTH_CLIENT_CACHE,
        ...securityHeaders,
        "Content-Security-Policy": defaultCsp,
      },
    });
  }

  if (pathname === "/" || pathname.startsWith("/api/") || pathname === "/_shell") {
    return withAppHeaders(
      await handleApp(request),
      securityHeaders,
      defaultCsp,
      allowUnsafeInlineScripts,
    );
  }

  if (
    pathname.startsWith("/assets/") ||
    hasFileExtension(pathname) ||
    (request.method !== "GET" && request.method !== "HEAD")
  ) {
    return new Response(null, {
      status: 404,
      headers: {
        ...securityHeaders,
        "Content-Security-Policy": defaultCsp,
        "Cache-Control": "no-store",
      },
    });
  }

  if (assets) {
    // Cloudflare does not apply `public/_headers` to responses fetched via `env.ASSETS.fetch()`,
    // so compute the deployed `/app-shell`'s inline-script hashes once per isolate and attach them.
    if (!allowUnsafeInlineScripts && !shellCspCache?.value) {
      const shell = await assets.fetch(
        new Request(new URL("/app-shell", url.origin), { method: "GET" }),
      );
      if (shell.ok) {
        const html = await shell.text();
        const csp = buildContentSecurityPolicy(await inlineScriptHashes(html));
        if (shellCspCache) {
          shellCspCache.value = csp;
        }
        return withHeaders(
          new Response(request.method === "HEAD" ? null : html, {
            status: shell.status,
            statusText: shell.statusText,
            headers: shell.headers,
          }),
          securityHeaders,
          csp,
          "no-cache",
        );
      }
    } else {
      const shell = await assets.fetch(
        new Request(new URL("/app-shell", url.origin), { method: request.method }),
      );
      if (shell.ok) {
        return withHeaders(shell, securityHeaders, shellCspCache?.value ?? defaultCsp, "no-cache");
      }
    }
  }

  return withAppHeaders(
    await handleApp(request),
    securityHeaders,
    defaultCsp,
    allowUnsafeInlineScripts,
  );
}
