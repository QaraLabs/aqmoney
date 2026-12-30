// The worker: the receipt and OAuth client routes (/api/*), the landing page (`/`), and fallback
// handling for requests that match no static asset (404 for missing files, `/app-shell` for app
// routes). Existing static files are served directly without running the worker (worker.config.ts).
import { env } from "cloudflare:workers";
import handler, { createServerEntry } from "@tanstack/react-start/server-entry";

import { paraglideMiddleware } from "@aqmoney/core/shared/i18n/server.js";

import { handleWorkerRequest } from "./server-routing.ts";

// The same headers public/_headers gives the static files; Cloudflare does not apply that file to
// the worker's responses. Keep the two in step.
const securityHeaders = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://www.google.com https://*.gstatic.com; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; frame-src https://consumer.oofd.kz https://consumer.wofd.kz https://cabinet.wofd.kz https://consumer.kofd.kz https://cabinet.kofd.kz; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
};

const LANDING_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
  Vary: "Cookie, Accept-Language",
};

// The landing page depends solely on the resolved locale (en, ru, kk) and carries no user data.
// Caching the rendered HTML per locale avoids repeating React SSR on every visit in production.
const landingCache = new Map<string, { readonly body: string; readonly contentType: string }>();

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
      headers: { "Content-Type": hit.contentType, ...LANDING_CACHE_HEADERS },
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
  if (body !== "") {
    landingCache.set(locale, { body, contentType });
  }
  return new Response(body, {
    status: 200,
    headers: { "Content-Type": contentType, ...LANDING_CACHE_HEADERS },
  });
}

export default createServerEntry({
  // Paraglide reads the locale from the request (the stored cookie, else Accept-Language) for the
  // messages rendered during it.
  fetch: (request, opts) =>
    handleWorkerRequest(request, {
      assets: env.ASSETS,
      securityHeaders,
      handleApp: (req) =>
        paraglideMiddleware(req, ({ request, locale }) =>
          renderLanding(request, locale, (target) => handler.fetch(target, opts)),
        ),
    }),
});
