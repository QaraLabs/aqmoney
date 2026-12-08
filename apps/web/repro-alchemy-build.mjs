// temporary: reproduce Alchemy's vite build with visible logs
import cloudflare from "/Users/wsehl/.t3/worktrees/aqmoney/t3-bcf64cbe-ee32627cf2782f11/node_modules/.pnpm/@alchemy.run+cloudflare-runtime@2.0.0-beta.88_@distilled.cloud+cloudflare@1.0.0-rc.23_e_252db490af02d127160d28358c23b4a3/node_modules/@alchemy.run/cloudflare-runtime/dist/vite/node/plugin.mjs";
import * as vite from "vite";
process.env.ALCHEMY_CLOUDFLARE_VITE_INJECTED = "1";
const builder = await vite.createBuilder(
  {
    root: process.cwd(),
    plugins: [
      cloudflare({
        main: process.cwd() + "/src/server.ts",
        compatibilityDate: "2026-11-01",
        compatibilityFlags: ["nodejs_compat", "new_module_registry"],
      }),
    ],
    logLevel: "info",
  },
  null,
);
await builder.buildApp();
