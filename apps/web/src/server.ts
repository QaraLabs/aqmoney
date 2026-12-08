// The worker: the receipt call (/api/*) and the landing page (`/`), which it renders for each
// request in the reader's language. Every other page is the prerendered shell, served as a static
// file without the worker (worker.config.ts).
import handler, { createServerEntry } from "@tanstack/react-start/server-entry";

import { paraglideMiddleware } from "#/shared/i18n/server.js";

// The same headers public/_headers gives the static files; Cloudflare does not apply that file to
// the worker's responses. Keep the two in step.
const securityHeaders = {
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://www.google.com https://*.gstatic.com; connect-src 'self' https://api.zenmoney.ru https://api.aqmoney.app https://api.frankfurter.dev; frame-src https://consumer.oofd.kz https://consumer.wofd.kz https://cabinet.wofd.kz https://consumer.kofd.kz https://cabinet.kofd.kz; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
};

export default createServerEntry({
  // Paraglide reads the locale from the request (the stored cookie, else Accept-Language) for the
  // messages rendered during it.
  fetch: async (request, opts) => {
    const response = await paraglideMiddleware(request, ({ request }) =>
      handler.fetch(request, opts),
    );
    for (const [name, value] of Object.entries(securityHeaders)) {
      response.headers.set(name, value);
    }
    return response;
  },
});
