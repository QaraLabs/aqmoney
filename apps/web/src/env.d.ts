interface ImportMetaEnv {
  /** The build's version, the last release plus the commits on top (`1.0.0+3.ab12cd3`), set at
   * build time in vite.config.ts. */
  readonly APP_VERSION: string;
}

// The worker's bindings (worker.config.ts), for server code. Declared by hand: the Workers
// runtime's own types would clash with the DOM types the app needs.
declare module "cloudflare:workers" {
  import type { RateLimit } from "#/routes/api/receipt/-lib/relay.server.ts";

  export const env: {
    readonly ASSETS?: { fetch(request: Request | string | URL): Promise<Response> };
    readonly RECEIPT_LIMIT: RateLimit;
  };
}
