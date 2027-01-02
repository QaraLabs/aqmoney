import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    // @effect/vitest reads the suite being collected from the runner. Loaded by Node, outside
    // the runner's module graph, it gets a second copy of the runner that has no suite.
    server: { deps: { inline: ["@effect/vitest"] } },
  },
});
