// The service worker. vite.config.ts fills in the version and the precache list at build time and emits this file as
// /sw.js. It makes the app open offline and nothing more: it holds the app's own static files (the shell
// and the hashed assets), never an API answer and never finance data, which lives in IndexedDB. It does not
// control the landing page (`/`), which the worker renders per request, and it never takes over by itself:
// a new version waits until the reader accepts it (lib/pwa.ts), so a session is not swapped mid-use.

const CACHE = "aqmoney-__VERSION__";
const SHELL = "/app-shell";
const PRECACHE = []; // replaced at build time

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      ),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") void self.skipWaiting();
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
    if (!/\.[a-z0-9]+$/i.test(url.pathname)) event.respondWith(fromCache(SHELL, SHELL));
    return;
  }
  event.respondWith(fromCache(request, request, url.pathname.startsWith("/assets/")));
});

// The cached copy, else the network. A cache cleared by signing out refills here with what the page asks
// for; `keep` says whether to store what the network gave (the shell and the hashed assets, which never change).
async function fromCache(key, request, keep = true) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(key);
  if (hit) return hit;
  const response = await fetch(request);
  if (keep && response.ok) void cache.put(key, response.clone());
  return response;
}
