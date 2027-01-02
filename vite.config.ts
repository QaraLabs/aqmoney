import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

const generated = [
  "**/routeTree.gen.ts",
  "packages/core/src/shared/i18n/**",
  // the native project Expo writes from app.config.ts, and the bank logos drawn from contrib/banks
  "apps/mobile/ios/**",
  "apps/mobile/src/lib/bank-logos.gen.ts",
  "contrib/**",
  ".repos/**",
];

export default defineConfig({
  fmt: {
    // The recordings of ZenMoney stay byte for byte as they were recorded.
    ignorePatterns: [...generated, "apps/server/testdata/**", "packages/engine/testdata/**"],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      ...generated,
      "apps/server/testdata/**",
      "packages/engine/testdata/**",
    ],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    // Every rule holds everywhere else. An exception names the files and the reason; one line's
    // goes beside it (`oxlint-disable-next-line rule -- reason`).
    overrides: [
      {
        // Effect's modules, and ours in its style, are read as namespaces (apps/server/AGENTS.md).
        files: [
          "apps/server/**",
          "packages/engine/**",
          "packages/mcp/**",
          "apps/web/alchemy.run.ts",
        ],
        rules: { "import/no-namespace": "off" },
      },
      {
        // Command line programs: the console is what they answer on.
        files: ["scripts/**", ".agents/skills/release-video/scripts/**"],
        rules: { "no-console": "off" },
      },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    cache: true,
  },
});
