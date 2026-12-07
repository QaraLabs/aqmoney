import { defineConfig } from "vite-plus";

const generated = ["**/routeTree.gen.ts", "apps/web/src/shared/i18n/**", "contrib/**", ".repos/**"];

export default defineConfig({
  fmt: {
    // The server's recordings of ZenMoney stay byte for byte as they were recorded.
    ignorePatterns: [...generated, "apps/server/testdata/**"],
  },
  lint: {
    ignorePatterns: generated,
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    cache: true,
  },
});
