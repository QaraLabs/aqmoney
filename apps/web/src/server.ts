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

export default createServerEntry({
  // Paraglide reads the locale from the request (the stored cookie, else Accept-Language) for the
  // messages rendered during it.
  fetch: (request, opts) =>
    handleWorkerRequest(request, {
      assets: env.ASSETS,
      securityHeaders,
      handleApp: (req) => paraglideMiddleware(req, ({ request }) => handler.fetch(request, opts)),
    }),
});
