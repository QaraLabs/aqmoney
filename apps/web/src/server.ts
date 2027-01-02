// The worker: the receipt and OAuth client routes (/api/*), the landing page (`/`), and fallback
// handling for requests that match no static asset (404 for missing files, `/app-shell` for app
// routes). Existing static files are served directly without running the worker (worker.config.ts).
import { env } from "cloudflare:workers";
import handler, { createServerEntry } from "@tanstack/react-start/server-entry";

import { paraglideMiddleware } from "@aqmoney/core/shared/i18n/server.js";

import { SECURITY_HEADERS, buildContentSecurityPolicy, inlineScriptHashes } from "#/lib/csp.ts";
import { handleWorkerRequest } from "./server-routing.ts";
import type { ShellCspCache } from "./server-routing.ts";

const LANDING_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
  Vary: "Cookie, Accept-Language",
};

// The landing page depends solely on the resolved locale (en, ru, kk) and carries no user data.
// Caching the rendered HTML and its computed inline-script CSP per locale avoids repeating React
// SSR or SHA-256 hashing on every visit in production, while staying safe for public caching.
const landingCache = new Map<
  string,
  { readonly body: string; readonly contentType: string; readonly csp: string }
>();
const shellCspCache: ShellCspCache = {};

async function renderLanding(
  request: Request,
  locale: string,
  render: (req: Request) => Promise<Response> | Response,
): Promise<Response> {
  const url = new URL(request.url);
  if (
    !import.meta.env.PROD ||
    url.pathname !== "/" ||
    url.search !== "" ||
    (request.method !== "GET" && request.method !== "HEAD")
  ) {
    return render(request);
  }
  const hit = landingCache.get(locale);
  if (hit) {
    return new Response(request.method === "HEAD" ? null : hit.body, {
      status: 200,
      headers: {
        "Content-Type": hit.contentType,
        "Content-Security-Policy": hit.csp,
        ...LANDING_CACHE_HEADERS,
      },
    });
  }
  const response = await render(request);
  if (response.status !== 200) {
    return response;
  }
  const contentType = response.headers.get("Content-Type") ?? "text/html; charset=utf-8";
  if (request.method === "HEAD") {
    return new Response(null, {
      status: 200,
      headers: { "Content-Type": contentType, ...LANDING_CACHE_HEADERS },
    });
  }
  const body = await response.text();
  const csp = buildContentSecurityPolicy(await inlineScriptHashes(body));
  if (body !== "") {
    landingCache.set(locale, { body, contentType, csp });
  }
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Security-Policy": csp,
      ...LANDING_CACHE_HEADERS,
    },
  });
}

export default createServerEntry({
  // Paraglide reads the locale from the request (the stored cookie, else Accept-Language) for the
  // messages rendered during it.
  fetch: (request, opts) =>
    handleWorkerRequest(request, {
      assets: env.ASSETS,
      securityHeaders: SECURITY_HEADERS,
      allowUnsafeInlineScripts: import.meta.env.DEV,
      shellCspCache,
      handleApp: (req) =>
        paraglideMiddleware(req, ({ request, locale }) =>
          renderLanding(request, locale, (target) => handler.fetch(target, opts)),
        ),
    }),
});
