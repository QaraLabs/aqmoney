import type { BetterAuthOptions } from "better-auth";

/**
 * The better-auth options that decide its tables and endpoints. Kept apart from the instance so
 * the CLI config (auth.config.ts) reads the same ones: after a change here, regenerate
 * src/persistence/schema/auth.ts and write a migration.
 */
export const authOptions = {
  basePath: "/api/auth",
  emailAndPassword: { enabled: true },
  // Finance data stays here: better-auth reports usage to its own servers unless told not to.
  telemetry: { enabled: false },
} satisfies BetterAuthOptions;
