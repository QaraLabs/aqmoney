import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { defineConfig, lazyPlugins } from "vite-plus";
import type { Plugin } from "vite-plus";
import { devtools } from "@tanstack/devtools-vite";

import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import alchemyCloudflare from "@alchemy.run/cloudflare-runtime/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

import viteReact from "@vitejs/plugin-react";
import { z } from "zod";
import tailwindcss from "@tailwindcss/vite";

import { applyShellCspToHeaders, inlineScriptHashes, verifyShellHeaders } from "./src/lib/csp.ts";
import { worker } from "./worker.config.ts";

const clientOutDir = fileURLToPath(new URL("dist/client/", import.meta.url));

// The prerendered shell is the same page for every URL. The framework renders it for `/_shell`,
// which the app's catch-all route matches, so it would preload the app layout's code (the whole
// app shell) for every reader, the connect screen's included; the shell keeps only the preloads of
// the entry's own static imports. A screen's own code would then load only once that code has run
// and matched the route, a full round trip later. The client build records, per screen, the chunks
// its route components need beyond the entry, and the shell gets a head script that preloads those
// of the screen this reader will get: the URL's for the app, locked or not, else connect (`data-boot`,
// set by `bootScript` in src/lib/boot.ts just before).
const screenChunks = new Map<string, Array<string>>();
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
        if (seen.has(file)) {
          return seen;
        }
        seen.add(file);
        for (const imported of chunks.get(file)?.imports ?? []) {
          closure(imported, seen);
        }
        return seen;
      };
      const initial = new Set<string>();
      for (const chunk of chunks.values()) {
        if (chunk.isEntry) {
          closure(chunk.fileName, initial);
        }
      }
      const byRoute = new Map<string, Array<string>>();
      for (const chunk of chunks.values()) {
        // `(app)/overview/index` or `(app)/route`, from the route component's split chunk
        const route = chunk.facadeModuleId?.match(/\/routes\/(.+)\.tsx\?tsr-split=component$/)?.[1];
        if (route) {
          byRoute.set(
            route,
            [...closure(chunk.fileName)].filter((f) => !initial.has(f)),
          );
        }
      }
      entryChunks.clear();
      for (const file of initial) {
        entryChunks.add(file);
      }
      screenChunks.clear();
      for (const [route, files] of byRoute) {
        const leaf = route.match(/^\((app|auth)\)\/([^/]+)\/index$/);
        if (!leaf) {
          continue;
        }
        const layout = byRoute.get(`(${leaf[1]})/route`) ?? [];
        // a section with a layout of its own, as Settings has
        const section = byRoute.get(`(${leaf[1]})/${leaf[2]}/route`) ?? [];
        // the app's screens by their path, the connect screen by its `data-boot` name
        const key = leaf[1] === "app" ? `/${leaf[2]}` : leaf[2];
        screenChunks.set(key, [...new Set([...layout, ...section, ...files])]);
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
  var key = boot === "connect" ? boot : location.pathname.replace(/[/]+$/, "") || "/overview";
  (screens[key] || []).forEach(function (file) {
    var link = document.createElement("link");
    link.rel = "modulepreload";
    link.href = "/" + file;
    document.head.appendChild(link);
  });
})();</script>`;
}

// The service worker (src/sw.js) with the build's file list. It precaches the shell and every script,
// style and font the build emitted, so any app page opens offline; the icons (574 small SVGs) are
// cached as the page asks for them. Its version is a hash of those files' names, which carry their
// content hashes, so /sw.js changes exactly when a build does, and the reader is offered the update.
const precachedPublic = [
  "/manifest.webmanifest",
  "/manifest.ru.webmanifest",
  "/manifest.kk.webmanifest",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/favicon.ico",
];
let buildHash = "";
// Flat app routes that have no child paths under them. Emitting static `.html` copies of the
// prerendered shell lets Cloudflare Static Assets serve direct visits and hard reloads at the edge
// with zero Worker invocations (preserving the free plan's 100k/day Worker quota for the API).
const staticShellRoutes = [
  "overview",
  "transactions",
  "budget",
  "analytics",
  "insights",
  "net-worth",
  "schedule",
  "projections",
  "subscriptions",
  "events",
  "wrapped",
  "demo",
] as const;

function serviceWorker(): Plugin {
  return {
    name: "aqmoney:service-worker",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle(_, bundle) {
      const assets = Object.keys(bundle)
        .filter(
          (file) => /\.(js|css|woff2)$/.test(file) && !/^assets\/(ui-kit|fixture)-/.test(file),
        )
        .sort()
        .map((file) => `/${file}`);
      const precache = ["/app-shell", ...precachedPublic, ...assets];
      const source = readFileSync(new URL("src/sw.js", import.meta.url), "utf8");
      // Include `_headers` and the shell preload script in the SW version so a headers-only or
      // shell-only deploy bumps `/sw.js` and `<meta name="app-build">` together, replacing any
      // cached `/app-shell` and its headers atomically.
      const headersTemplate = readFileSync(new URL("public/_headers", import.meta.url), "utf8");
      const hash = createHash("sha256")
        .update(source)
        .update("\n")
        .update(precache.join("\n"))
        .update("\n")
        .update(headersTemplate)
        .update("\n")
        .update(screenPreloadScript())
        .digest("hex")
        .slice(0, 12);
      buildHash = hash;
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: source
          .replaceAll("__VERSION__", hash)
          .replace("const PRECACHE = [];", `const PRECACHE = ${JSON.stringify(precache)};`),
      });
    },
  };
}

// The version of the build, shown in Settings: the last release (a `vx.y.z` tag, shared with the
// server) and, past it, the commits on top as build metadata, `1.0.0+3.ab12cd3`. Without
// the tags (a shallow clone, a source download) it is the version in package.json.
const { version: released } = z
  .object({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8")));
function buildVersion() {
  try {
    const described = execFileSync("git", ["describe", "--tags", "--match", "v[0-9]*"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const [, tag = released, commits, sha] =
      /^v(.+?)(?:-(\d+)-g([0-9a-f]+))?$/.exec(described) ?? [];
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
          main: fileURLToPath(new URL(worker.main, import.meta.url)),
          compatibilityDate: worker.compatibilityDate,
          compatibilityFlags: worker.compatibilityFlags,
        })
      : false;
  }
  return cloudflare({
    viteEnvironment: { name: "ssr" },
    config: {
      name: "aqmoney",
      main: worker.main,
      compatibility_date: worker.compatibilityDate,
      compatibility_flags: worker.compatibilityFlags,
      assets: {
        binding: "ASSETS",
        run_worker_first: worker.runWorkerFirst,
        not_found_handling: "none",
      },
      ratelimits: [
        {
          name: "RECEIPT_LIMIT",
          namespace_id: String(worker.receiptLimit.namespaceId),
          simple: { limit: worker.receiptLimit.limit, period: worker.receiptLimit.period },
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
    // Compiles messages into packages/core/src/shared/i18n. Options live in its project.inlang/paraglide.config.ts,
    // which the `prepare` compile reads too.
    paraglideVitePlugin({ project: "../../packages/core/project.inlang" }),
    tailwindcss(),
    // One Cloudflare Worker, `aqmoney` (worker.config.ts, src/server.ts), serves the app. Its
    // app pages are static: the build prerenders one HTML shell, and every app route renders in
    // the browser, so finance data never passes through server rendering. Existing static files
    // are served directly without running the worker; unmatched requests reach `src/server.ts`,
    // which returns 404 (`no-store`) for missing files and serves `/app-shell` from `ASSETS` for
    // app page routes. The worker also renders the landing page (`/`) in the reader's language and
    // serves `/api/*`. Tests run in Node, not in the Workers runtime the plugin starts.
    !process.env.VITEST && workerPlugin(isPreview),
    tanstackStart({
      spa: {
        enabled: true,
        // Rendered for a path no route renders on the server; `/` is the landing page.
        maskPath: "/_shell",
        prerender: {
          outputPath: "/index",
          onSuccess: async ({ html }) => {
            const buildMeta = buildHash ? `<meta name="app-build" content="${buildHash}" />` : "";
            const shell = html
              .replaceAll(
                /<link rel="modulepreload" href="\/([^"]+)"[^>]*>/g,
                (link, file: string) => (entryChunks.has(file) ? link : ""),
              )
              .replace("</head>", `${buildMeta}${screenPreloadScript()}</head>`);
            const headersTemplate = readFileSync(
              new URL("public/_headers", import.meta.url),
              "utf8",
            );
            const builtHeaders = applyShellCspToHeaders(
              headersTemplate,
              await inlineScriptHashes(shell),
            );
            await verifyShellHeaders(shell, builtHeaders);
            await Promise.all([
              writeFile(`${clientOutDir}index.html`, shell),
              // The same shell under a name of its own, for the service worker to cache: Cloudflare
              // redirects /index.html to `/`, which is the landing page, not the shell.
              writeFile(`${clientOutDir}app-shell.html`, shell),
              writeFile(`${clientOutDir}_headers`, builtHeaders),
              ...staticShellRoutes.map((route) => writeFile(`${clientOutDir}${route}.html`, shell)),
            ]);
          },
        },
      },
      // Only the shell is prerendered. Discovered static routes would otherwise be
      // server-rendered into their own HTML files.
      prerender: { autoStaticPathsDiscovery: false },
    }),
    viteReact(),
    screenPreloads(),
    serviceWorker(),
  ]),
}));

export default config;
