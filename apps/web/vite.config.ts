import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { defineConfig, lazyPlugins, type Plugin } from "vite-plus";
import { devtools } from "@tanstack/devtools-vite";

import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import alchemyCloudflare from "@alchemy.run/cloudflare-runtime/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

import viteReact from "@vitejs/plugin-react";
import { z } from "zod";
import tailwindcss from "@tailwindcss/vite";

import * as Worker from "./worker.config.ts";

const clientOutDir = fileURLToPath(new URL("dist/client/", import.meta.url));

// The prerendered shell is the same page for every URL. The framework renders it for `/_shell`,
// which the app's catch-all route matches, so it would preload the app layout's code (the whole
// app shell) for every reader, the connect screen's included; the shell keeps only the preloads of
// the entry's own static imports. A screen's own code would then load only once that code has run
// and matched the route, a full round trip later. The client build records, per screen, the chunks
// its route components need beyond the entry, and the shell gets a head script that preloads those
// of the screen this reader will get: the URL's for the app, else connect (`data-boot`, set by
// `bootScript` in src/lib/boot.ts just before).
const screenChunks = new Map<string, string[]>();
const entryChunks = new Set<string>();

function screenPreloads(): Plugin {
  return {
    name: "aqmoney:screen-preloads",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle(_, bundle) {
      const chunks = new Map(
        Object.values(bundle).flatMap((c) =>
          c.type === "chunk" ? [[c.fileName, c] as const] : [],
        ),
      );
      const closure = (file: string, seen = new Set<string>()): Set<string> => {
        if (seen.has(file)) return seen;
        seen.add(file);
        for (const imported of chunks.get(file)?.imports ?? []) closure(imported, seen);
        return seen;
      };
      const initial = new Set<string>();
      for (const chunk of chunks.values()) if (chunk.isEntry) closure(chunk.fileName, initial);
      const byRoute = new Map<string, string[]>();
      for (const chunk of chunks.values()) {
        // `(app)/overview/index` or `(app)/route`, from the route component's split chunk
        const route = chunk.facadeModuleId?.match(/\/routes\/(.+)\.tsx\?tsr-split=component$/)?.[1];
        if (route)
          byRoute.set(
            route,
            [...closure(chunk.fileName)].filter((f) => !initial.has(f)),
          );
      }
      entryChunks.clear();
      for (const file of initial) entryChunks.add(file);
      screenChunks.clear();
      for (const [route, files] of byRoute) {
        const leaf = route.match(/^\((app|auth)\)\/([^/]+)\/index$/);
        if (!leaf) continue;
        const layout = byRoute.get(`(${leaf[1]})/route`) ?? [];
        // the app's screens by their path, the connect screen by its `data-boot` name
        const key = leaf[1] === "app" ? `/${leaf[2]}` : leaf[2];
        screenChunks.set(key, [...new Set([...layout, ...files])]);
      }
    },
  };
}

function screenPreloadScript(): string {
  const screens = Object.fromEntries(screenChunks);
  // `/` redirects to the overview
  return `<script>(function () {
  var screens = ${JSON.stringify(screens)};
  var boot = document.documentElement.dataset.boot;
  var key = boot === "app" ? location.pathname.replace(/[/]+$/, "") || "/overview" : boot;
  (screens[key] || []).forEach(function (file) {
    var link = document.createElement("link");
    link.rel = "modulepreload";
    link.href = "/" + file;
    document.head.appendChild(link);
  });
})();</script>`;
}

// The version of the build, shown in Settings: the last release (a `@aqmoney/web@x.y.z` tag made
// by Changesets) and, past it, the commits on top as build metadata, `1.0.0+3.ab12cd3`. Without
// the tags (a shallow clone, a source download) it is the version in package.json.
const { version: released } = z
  .object({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8")));
function buildVersion() {
  try {
    const described = execFileSync("git", ["describe", "--tags", "--match", "@aqmoney/web@*"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const [, tag = released, commits, sha] =
      /^@aqmoney\/web@(.+?)(?:-(\d+)-g([0-9a-f]+))?$/.exec(described) ?? [];
    return commits ? `${tag}+${commits}.${sha}` : tag;
  } catch {
    return released;
  }
}
const version = buildVersion();

/**
 * The Cloudflare plugin that builds and runs the worker. Alone (`vp dev`, `vp build`) it is
 * Cloudflare's own, with the worker's settings from worker.config.ts. Under Alchemy
 * (alchemy.run.ts) Alchemy adds its plugin to the build itself, so none is added here; but the
 * prerender then starts a preview server from this file alone, which needs Alchemy's plugin to
 * run the worker Alchemy just built.
 */
function workerPlugin(isPreview: boolean | undefined) {
  if (process.env.ALCHEMY_CLOUDFLARE_VITE_INJECTED === "1") {
    return isPreview
      ? alchemyCloudflare({
          main: fileURLToPath(new URL(Worker.main, import.meta.url)),
          compatibilityDate: Worker.compatibilityDate,
          compatibilityFlags: Worker.compatibilityFlags,
        })
      : false;
  }
  return cloudflare({
    viteEnvironment: { name: "ssr" },
    config: {
      name: "aqmoney",
      main: Worker.main,
      compatibility_date: Worker.compatibilityDate,
      compatibility_flags: Worker.compatibilityFlags,
      assets: {
        run_worker_first: Worker.runWorkerFirst,
        not_found_handling: "single-page-application",
      },
      ratelimits: [
        {
          name: "RECEIPT_LIMIT",
          namespace_id: String(Worker.receiptLimit.namespaceId),
          simple: { limit: Worker.receiptLimit.limit, period: Worker.receiptLimit.period },
        },
      ],
    },
  });
}

const config = defineConfig(({ isPreview }) => ({
  define: { "import.meta.env.APP_VERSION": JSON.stringify(version) },
  resolve: { tsconfigPaths: true },
  plugins: lazyPlugins(() => [
    // The devtools mirror the browser console into the dev server's terminal and back. Off: it
    // would copy whatever the app logs (finance data included) out of the browser, and the two
    // mirrors echo each other, so one logged error grew the dev log by gigabytes.
    devtools({ consolePiping: { enabled: false } }),
    // Compiles messages into src/shared/i18n. Options live in project.inlang/paraglide.config.ts,
    // which the `prepare` compile reads too.
    paraglideVitePlugin({ project: "./project.inlang" }),
    tailwindcss(),
    // One Cloudflare Worker, `aqmoney` (worker.config.ts, src/server.ts), serves the app. Its
    // app pages are static: the build prerenders one HTML shell, and every app route renders in
    // the browser, so finance data never passes through server rendering. Cloudflare serves the
    // shell as an asset for every page (`not_found_handling`), for free and without running the
    // worker, so a deep link boots the app. The worker runs for the landing page (`/`), which
    // it renders in the reader's language, and for the receipt call (routes/api/receipt), the one
    // request a browser cannot make itself. Tests run in Node, not in the Workers runtime the
    // plugin starts.
    !process.env.VITEST && workerPlugin(isPreview),
    tanstackStart({
      spa: {
        enabled: true,
        // Rendered for a path no route renders on the server; `/` is the landing page.
        maskPath: "/_shell",
        prerender: {
          outputPath: "/index",
          onSuccess: async ({ html }) => {
            await writeFile(
              `${clientOutDir}index.html`,
              html
                .replace(
                  /<link rel="modulepreload" href="\/([^"]+)"[^>]*>/g,
                  (link, file: string) => (entryChunks.has(file) ? link : ""),
                )
                .replace("</head>", `${screenPreloadScript()}</head>`),
            );
          },
        },
      },
      // Only the shell is prerendered. Discovered static routes would otherwise be
      // server-rendered into their own HTML files.
      prerender: { autoStaticPathsDiscovery: false },
    }),
    viteReact(),
    screenPreloads(),
  ]),
}));

export default config;
