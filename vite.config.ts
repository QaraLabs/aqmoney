import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

const generated = ["**/routeTree.gen.ts", "apps/web/src/shared/i18n/**", "contrib/**", ".repos/**"];

export default defineConfig({
  fmt: {
    // The server's recordings of ZenMoney stay byte for byte as they were recorded.
    ignorePatterns: [...generated, "apps/server/testdata/**"],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    // The server's test plugins are written the way ZenPlugins' own are.
    ignorePatterns: [...cloudflare.ignorePatterns, ...generated, "apps/server/testdata/**"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    // Every rule holds everywhere else. An exception names the files and the reason; one line's
    // goes beside it (`oxlint-disable-next-line rule -- reason`).
    overrides: [
      {
        // Effect's modules, and ours in its style, are read as namespaces (apps/server/AGENTS.md).
        files: ["apps/server/**", "apps/web/alchemy.run.ts"],
        rules: { "import/no-namespace": "off" },
      },
      {
        // Command line programs: the console is what they answer on.
        files: ["scripts/**", ".agents/skills/release-video/scripts/**"],
        rules: { "no-console": "off" },
      },
      {
        // Runs other people's bank plugins, in a process of its own: what they export, pass and
        // answer has no type, and the file may import nothing that would check it.
        files: ["apps/server/src/banks/host.ts"],
        rules: {
          "@nkzw/no-instanceof": "off",
          "no-console": "off",
          "quality/no-known-value-widening": "off",
          "quality/no-reflect-apply": "off",
          "quality/no-reflect-get": "off",
          "quality/no-unknown-returns": "off",
          "quality/no-unsafe-dictionary-type": "off",
          "typescript/no-unsafe-call": "off",
          "typescript/no-unsafe-return": "off",
        },
      },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  run: {
    cache: true,
  },
});
