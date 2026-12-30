// The service worker. vite.config.ts fills in the version and the precache list at build time and emits this file as
// /sw.js. It makes the app open offline and nothing more: it holds the app's own static files (the shell
// and the hashed assets), never an API answer and never finance data, which lives in IndexedDB. It does not
// control the landing page (`/`), which the worker renders per request. Navigations try the network first
// so opening or reloading the app immediately loads a new release; a new worker activates once its precache
// finishes, and open tabs reload into it when idle (lib/pwa.ts).

const VERSION = "__VERSION__";
const CACHE = `aqmoney-${VERSION}`;
const SHELL = "/app-shell";
const PRECACHE = []; // replaced at build time
const NAVIGATION_TIMEOUT_MS = 4000;

const isHtml = (response) => response.headers.get("content-type")?.includes("text/html") ?? false;
const isAssetPath = (pathname) => pathname.startsWith("/assets/") || /\.[a-z0-9]+$/i.test(pathname);

// Ensures a non-HTML asset (JS, CSS, font, icon, manifest) is never stored or served as HTML,
// which can happen if a fallback page was cached under an asset URL.
function isValidResponse(pathname, response) {
  if (!response.ok) {
    return false;
  }
  if (pathname === SHELL) {
    return !response.redirected && isHtml(response);
  }
  if (isAssetPath(pathname)) {
    return !isHtml(response);
  }
  return true;
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheAll().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") {
    event.waitUntil(self.skipWaiting());
  } else if (event.data === "get-version") {
    event.ports[0]?.postMessage(VERSION);
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Not ours: other origins (ZenMoney, the AqMoney server, rates), the worker's own routes, and the
  // landing page, so none of them are cached or answered while offline.
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname === "/" ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/cdn-cgi/")
  ) {
    return;
  }
  if (request.mode === "navigate") {
    // Any app page is the one prerendered shell. A path with an extension is a file, not a page.
    if (!/\.[a-z0-9]+$/i.test(url.pathname)) {
      event.respondWith(fromNetworkFirst(SHELL));
    }
    return;
  }
  event.respondWith(fromCache(request, request, url.pathname.startsWith("/assets/")));
});

// Precaches the build's files. Hashed /assets/* never change, so the HTTP cache is safe; unhashed
// files (the shell, manifests, icons) bypass the HTTP cache so a new build never freezes an old shell.
// If an /assets/* entry comes back as HTML (e.g. a poisoned immutable HTTP cache from an earlier
// deploy), retry once with `cache: "reload"` so the browser refreshes and heals its HTTP cache.
async function precacheAll() {
  const cache = await caches.open(CACHE);
  const previousKeys = (await caches.keys()).filter((key) => key !== CACHE);
  const previousCaches = await Promise.all(previousKeys.map((key) => caches.open(key)));
  const findCachedAsset = async (url) => {
    for (const prev of previousCaches) {
      const hit = await prev.match(url);
      if (hit && isValidResponse(url, hit)) {
        return hit;
      }
    }
    return undefined;
  };
  await Promise.all(
    PRECACHE.map(async (url) => {
      if (url.startsWith("/assets/")) {
        // Content-hashed assets never change: reuse a valid copy from an earlier SW cache before
        // hitting the network so deploys do not re-download unchanged chunks.
        const existing = await findCachedAsset(url);
        if (existing) {
          await cache.put(url, existing.clone());
          return;
        }
      }
      const request = url.startsWith("/assets/")
        ? new Request(url)
        : new Request(url, { cache: "no-cache" });
      let response = await fetch(request);
      if (url.startsWith("/assets/") && !isValidResponse(url, response)) {
        response = await fetch(new Request(url, { cache: "reload" }));
      }
      if (!isValidResponse(url, response)) {
        throw new Error(`Precache failed for ${url}: ${response.status}`);
      }
      await cache.put(url, response);
    }),
  );
}

// Network-first for navigations so a reload or launch gets a new release at once, falling back to the
// cached shell offline or if the network stalls. Only writes to the cache when it was cleared (e.g.
// after sign-out), so an existing build's cached shell always matches its precached chunks.
async function fromNetworkFirst(shell) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(shell);
  if (cached && !self.navigator.onLine) {
    return cached;
  }
  const controller = cached ? new AbortController() : undefined;
  const timer = controller
    ? setTimeout(() => controller.abort(), NAVIGATION_TIMEOUT_MS)
    : undefined;
  try {
    const response = await fetch(new Request(shell, { cache: "no-cache" }), {
      signal: controller?.signal,
    });
    if (isValidResponse(shell, response)) {
      if (!cached) {
        void cache.put(shell, response.clone());
      }
      return response;
    }
  } catch {
    // Offline, aborted, or network error: fall back to the cached shell below.
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
  if (cached) {
    return cached;
  }
  return fetch(new Request(shell, { cache: "no-cache" }));
}

// The cached copy, else the network. A cache cleared by signing out refills here with what the page asks
// for; `keep` says whether to store what the network gave (the hashed assets, which never change).
// Never serves or stores HTML for a non-HTML asset path, and heals a poisoned HTTP cache on mismatch.
async function fromCache(key, request, keep = true) {
  const pathname = new URL(request.url).pathname;
  const cache = await caches.open(CACHE);
  const hit = await cache.match(key);
  if (hit) {
    if (isValidResponse(pathname, hit)) {
      return hit;
    }
    await cache.delete(key);
  }
  let response = await fetch(request);
  if (isAssetPath(pathname) && response.ok && isHtml(response)) {
    response = await fetch(new Request(request, { cache: "reload" }));
  }
  if (keep && isValidResponse(pathname, response)) {
    void cache.put(key, response.clone());
  }
  return response;
}
