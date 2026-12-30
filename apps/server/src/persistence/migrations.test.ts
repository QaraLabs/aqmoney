import { readdirSync, readFileSync } from "node:fs";

import { assert, it } from "vite-plus/test";

// Read as text: only Wrangler imports a .sql file.
it("gives the Worker every migration of the folder", () => {
  const bundled = readFileSync(new URL("./migrations.ts", import.meta.url), "utf8");
  for (const name of readdirSync(new URL("../../drizzle", import.meta.url))) {
    assert.include(bundled, `"../../drizzle/${name}/migration.sql"`);
    assert.include(bundled, `  "${name}": `);
  }
});
