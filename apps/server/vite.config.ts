import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    // A test that starts the whole server can take over the default 5 s on a busy CI runner.
    testTimeout: 20_000,
    setupFiles: ["./src/workerLimits.ts"],
    // @effect/vitest reads the suite being collected from the runner. Loaded by Node, outside
    // the runner's module graph, it gets a second copy of the runner that has no suite.
    server: { deps: { inline: ["@effect/vitest"] } },
  },
});
