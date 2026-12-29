import { defineConfig } from "@inlang/paraglide-js";

// Shared by the Vite plugin and the `paraglide-js compile` CLI, so dev, build, tests and the
// type-check step all generate the same runtime.
export default defineConfig({
  outdir: "./src/shared/i18n",
  outputStructure: "message-modules",
  emitTsDeclarations: true,
  // No locale in the URL. A stored choice wins, then the browser's languages, then English. The
  // choice is a cookie so the server, which renders the landing page, reads it too (src/server.ts).
  strategy: ["cookie", "preferredLanguage", "baseLocale"],
});
