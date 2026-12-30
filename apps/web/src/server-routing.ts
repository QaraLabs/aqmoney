// Routing for requests that reach the Cloudflare Worker (`src/server.ts`).
// Static files are served directly by Cloudflare Static Assets before the worker runs. Only `/`,
// `/api/*`, and requests that matched no static file reach here:
// - `/` and `/api/*` (and `/_shell` during build prerender) run the TanStack Start handler.
// - Missing files (`/assets/*`, paths with a file extension, or non-GET/HEAD requests) get a 404
//   with `Cache-Control: no-store`, so a missing hashed chunk is never answered with HTML or cached
//   under `/assets/*`'s immutable header.
// - App page routes (`/overview`, `/transactions`, ...) receive the prerendered `/app-shell` from
//   the `ASSETS` binding with `Cache-Control: no-cache`, falling back to the handler in dev when
//   no static shell exists yet.

import { clientMetadata } from "@aqmoney/core/shared/api/aqmoney/oauth.ts";

export interface AssetsFetcher {
  fetch(request: Request | string | URL): Promise<Response>;
}

const hasFileExtension = (pathname: string) => /\.[a-z0-9]+$/i.test(pathname);
const OAUTH_CLIENT_CACHE = "public, max-age=86400, s-maxage=86400";

function withHeaders(
  response: Response,
  securityHeaders: Readonly<Record<string, string>>,
  cacheControl?: string,
): Response {
  const headers = new Headers(response.headers);
  if (cacheControl) {
    headers.set("Cache-Control", cacheControl);
  }
  for (const [name, value] of Object.entries(securityHeaders)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function handleWorkerRequest(
  request: Request,
  {
    assets,
    securityHeaders,
    handleApp,
  }: {
    assets?: AssetsFetcher;
    securityHeaders: Readonly<Record<string, string>>;
    handleApp: (request: Request) => Promise<Response>;
  },
): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;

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
      },
    });
  }

  if (pathname === "/" || pathname.startsWith("/api/") || pathname === "/_shell") {
    return withHeaders(await handleApp(request), securityHeaders);
  }

  if (
    pathname.startsWith("/assets/") ||
    hasFileExtension(pathname) ||
    (request.method !== "GET" && request.method !== "HEAD")
  ) {
    return new Response(null, {
      status: 404,
      headers: { ...securityHeaders, "Cache-Control": "no-store" },
    });
  }

  if (assets) {
    const shell = await assets.fetch(
      new Request(new URL("/app-shell", url.origin), { method: request.method }),
    );
    if (shell.ok) {
      return withHeaders(shell, securityHeaders, "no-cache");
    }
  }

  return withHeaders(await handleApp(request), securityHeaders);
}
