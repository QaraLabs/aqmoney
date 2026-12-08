// What the app's Cloudflare Worker is, in one place: Alchemy deploys it with these settings
// (alchemy.run.ts), and `vp dev` and `vp build` run it with them (vite.config.ts).

/** The worker's own code: the receipt call (/api/*) and the landing page (`/`). */
export const main = "./src/server.ts";

export const compatibilityDate = "2026-11-01";
export const compatibilityFlags = ["nodejs_compat"];

/**
 * Only /api/* and the landing page (`/`, rendered in the reader's language) run the worker. Every
 * other path is a file, or else the prerendered shell (index.html), served without running the
 * worker; the app routes in the browser. So the worker never renders an app page, and a deep link
 * boots the app.
 */
export const runWorkerFirst = ["/api/*", "/"];

/**
 * The receipt call's rate limit, `RECEIPT_LIMIT` (typed in src/env.d.ts): per client IP and
 * Cloudflare location, so one visitor cannot spend the free plan's 100,000 worker requests a day.
 * `namespaceId` is any number unique within the account.
 */
export const receiptLimit = { namespaceId: 4201, limit: 30, period: 60 } as const;
