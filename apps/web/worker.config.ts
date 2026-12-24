// What the app's Cloudflare Worker is, in one place: Alchemy deploys it with these settings
// (alchemy.run.ts), and `vp dev` and `vp build` run it with them (vite.config.ts).

/** The worker's own code: the receipt call (/api/*) and the landing page (`/`). */
export const main = "./src/server.ts";

export const compatibilityDate = "2026-11-01";
export const compatibilityFlags = ["nodejs_compat"];

/**
 * `/api/*` and the landing page (`/`, rendered in the reader's language) always run the worker.
 * Every other path tries the static assets first (served directly without running the worker);
 * unmatched paths fall through to the worker (`src/server.ts`), which returns 404 (`no-store`)
 * for missing files (`/assets/*` or paths with a file extension) and serves `/app-shell` from the
 * `ASSETS` binding for app page routes.
 */
export const runWorkerFirst = ["/api/*", "/"];

/**
 * The receipt call's rate limit, `RECEIPT_LIMIT` (typed in src/env.d.ts): per client IP and
 * Cloudflare location, so one visitor cannot spend the free plan's 100,000 worker requests a day.
 * `namespaceId` is any number unique within the account.
 */
export const receiptLimit = { namespaceId: 4201, limit: 30, period: 60 } as const;
