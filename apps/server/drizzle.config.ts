import { defineConfig } from "drizzle-kit";

// `vp run @aqmoney/server#db:generate` writes a migration from the tables under
// src/persistence/schema; the server applies the folder at start (src/persistence/NodeDatabase.ts).
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/persistence/schema/*.ts",
  out: "./drizzle",
});
