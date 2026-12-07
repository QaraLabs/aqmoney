// Read only by better-auth's CLI, which prints the tables the options in src/auth/options.ts
// need (the command is in AGENTS.md). The server builds its own instance in src/auth/Auth.ts.
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/node-sqlite";

import { authOptions } from "./src/auth/options.ts";

export const auth = betterAuth({
  ...authOptions,
  database: drizzleAdapter(drizzle.mock(), { provider: "sqlite" }),
});
