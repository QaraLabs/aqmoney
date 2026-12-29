// Shared by capture.mjs and render.mjs: find a Chromium and serve a directory over HTTP.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { extname, join, normalize } from "node:path";

import { chromium } from "playwright-core";

/** `CHROME`, else the newest headless shell or Chromium in the Playwright cache. */
export function findChrome() {
  if (process.env.CHROME) {
    return process.env.CHROME;
  }
  const cache = join(homedir(), "Library/Caches/ms-playwright");
  const linuxCache = join(homedir(), ".cache/ms-playwright");
  const root = existsSync(cache) ? cache : linuxCache;
  if (!existsSync(root)) {
    throw new Error("No Playwright browser cache; set CHROME=/path/to/chrome");
  }
  const candidates = readdirSync(root)
    .filter((d) => d.startsWith("chromium_headless_shell-") || d.startsWith("chromium-"))
    .sort((a, b) => Number(b.split("-").at(-1)) - Number(a.split("-").at(-1)));
  for (const dir of candidates) {
    for (const rel of [
      "chrome-headless-shell-mac-arm64/chrome-headless-shell",
      "chrome-headless-shell-mac-x64/chrome-headless-shell",
      "chrome-headless-shell-linux64/chrome-headless-shell",
      "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
      "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
      "chrome-linux/chrome",
    ]) {
      const path = join(root, dir, rel);
      if (existsSync(path)) {
        return path;
      }
    }
  }
  throw new Error(`No Chromium found under ${root}; set CHROME=/path/to/chrome`);
}

export const launch = () => chromium.launch({ executablePath: findChrome() });

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".css": "text/css",
  ".woff2": "font/woff2",
};

/** Serves `dir` on a free port; the story fetches its beats' JSON, which file:// forbids. */
export function serve(dir) {
  const server = createServer((req, res) => {
    const path = normalize(join(dir, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (!path.startsWith(dir) || !existsSync(path) || statSync(path).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
    res.end(readFileSync(path));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }),
    );
  });
}
