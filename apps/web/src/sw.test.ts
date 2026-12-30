import { readFileSync } from "node:fs";
import vm from "node:vm";

import { describe, expect, it, vi } from "vite-plus/test";

const SW_SOURCE = readFileSync(new URL("./sw.js", import.meta.url), "utf8");

const keyOf = (req: Request | string) =>
  typeof req === "string" ? new URL(req, "https://aqmoney.app").href : req.url;

function makeCaches() {
  const stores = new Map<string, Map<string, Response>>();

  return {
    stores,
    open: async (name: string) => {
      let store = stores.get(name);
      if (!store) {
        store = new Map();
        stores.set(name, store);
      }
      return {
        match: async (req: Request | string) => store.get(keyOf(req))?.clone(),
        put: async (req: Request | string, res: Response) => {
          store.set(keyOf(req), res.clone());
        },
        delete: async (req: Request | string) => store.delete(keyOf(req)),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
}

function loadWorker({
  version = "v1",
  precache = ["/app-shell", "/assets/main.js"],
  fetchImpl,
  online = true,
}: {
  version?: string;
  precache?: Array<string>;
  fetchImpl: (request: Request) => Promise<Response>;
  online?: boolean;
}) {
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const caches = makeCaches();
  const skipWaiting = vi.fn(() => Promise.resolve());
  const claim = vi.fn(() => Promise.resolve());

  const selfObj = {
    location: new URL("https://aqmoney.app/sw.js"),
    navigator: { onLine: online },
    clients: { claim },
    skipWaiting,
    addEventListener(type: string, fn: (event: unknown) => void) {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
  };

  const source = SW_SOURCE.replaceAll("__VERSION__", version).replace(
    "const PRECACHE = [];",
    `const PRECACHE = ${JSON.stringify(precache)};`,
  );

  const context = vm.createContext({
    self: selfObj,
    caches,
    fetch: (input: Request | string, init?: RequestInit) => {
      const req =
        typeof input === "string"
          ? new Request(new URL(input, "https://aqmoney.app"), init)
          : new Request(input, init);
      return fetchImpl(req);
    },
    Request: class extends Request {
      constructor(input: RequestInfo | URL, init?: RequestInit) {
        super(typeof input === "string" ? new URL(input, "https://aqmoney.app") : input, init);
      }
    },
    Response,
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
  });

  vm.runInContext(source, context);

  async function runInstall() {
    const waits: Array<Promise<unknown>> = [];
    for (const fn of listeners.get("install") ?? []) {
      fn({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    }
    await Promise.all(waits);
  }

  async function runFetch(url: string, init?: RequestInit): Promise<Response | undefined> {
    let promised: Promise<Response> | undefined;
    const request = new Request(url, init);
    for (const fn of listeners.get("fetch") ?? []) {
      fn({
        request,
        respondWith: (p: Promise<Response>) => {
          promised = p;
        },
      });
    }
    return promised;
  }

  return { caches, runInstall, runFetch, skipWaiting };
}

describe("service worker cache validation", () => {
  it("retries precaching an /assets/* file with cache: reload when the first response is HTML", async () => {
    const calls: Array<{ path: string; cache: RequestCache }> = [];
    const { caches, runInstall } = loadWorker({
      precache: ["/app-shell", "/assets/main.js"],
      fetchImpl: async (req) => {
        const path = new URL(req.url).pathname;
        calls.push({ path, cache: req.cache });
        if (path === "/app-shell") {
          return new Response("<!doctype html>shell", {
            status: 200,
            headers: { "content-type": "text/html" },
          });
        }
        if (req.cache !== "reload") {
          // Simulates a poisoned immutable HTTP cache returning the old SPA HTML fallback.
          return new Response("<!doctype html>stale", {
            status: 200,
            headers: { "content-type": "text/html" },
          });
        }
        return new Response("console.log('ok')", {
          status: 200,
          headers: { "content-type": "application/javascript" },
        });
      },
    });

    await runInstall();

    expect(calls).toEqual([
      { path: "/app-shell", cache: "no-cache" },
      { path: "/assets/main.js", cache: "default" },
      { path: "/assets/main.js", cache: "reload" },
    ]);
    const cached = caches.stores.get("aqmoney-v1")?.get("https://aqmoney.app/assets/main.js");
    expect(cached?.headers.get("content-type")).toBe("application/javascript");
    expect(await cached?.text()).toBe("console.log('ok')");
  });

  it("fails precache instead of storing HTML under an /assets/* key", async () => {
    const { caches, runInstall } = loadWorker({
      precache: ["/assets/broken.js"],
      fetchImpl: async () =>
        new Response("<!doctype html>broken", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    });

    await expect(runInstall()).rejects.toThrow("Precache failed for /assets/broken.js");
    expect(caches.stores.get("aqmoney-v1")?.has("https://aqmoney.app/assets/broken.js")).toBe(
      false,
    );
  });

  it("evicts poisoned HTML from CacheStorage and refuses to cache HTML or 404 for /assets/*", async () => {
    const fetchModes: Array<RequestCache> = [];
    const { caches, runFetch } = loadWorker({
      fetchImpl: async (req) => {
        fetchModes.push(req.cache);
        const path = new URL(req.url).pathname;
        if (path === "/assets/missing.js") {
          return new Response(null, { status: 404 });
        }
        if (req.cache !== "reload") {
          return new Response("<!doctype html>poisoned", {
            status: 200,
            headers: { "content-type": "text/html" },
          });
        }
        return new Response("export const ok = 1;", {
          status: 200,
          headers: { "content-type": "text/javascript" },
        });
      },
    });

    const store = await caches.open("aqmoney-v1");
    await store.put(
      "https://aqmoney.app/assets/chunk.js",
      new Response("<!doctype html>cached-poison", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );

    const healed = await runFetch("https://aqmoney.app/assets/chunk.js");
    expect(healed?.status).toBe(200);
    expect(await healed?.text()).toBe("export const ok = 1;");
    expect(fetchModes).toEqual(["default", "reload"]);
    const stored = caches.stores.get("aqmoney-v1")?.get("https://aqmoney.app/assets/chunk.js");
    expect(stored?.headers.get("content-type")).toBe("text/javascript");

    const missing = await runFetch("https://aqmoney.app/assets/missing.js");
    expect(missing?.status).toBe(404);
    expect(caches.stores.get("aqmoney-v1")?.has("https://aqmoney.app/assets/missing.js")).toBe(
      false,
    );
  });

  it("reuses unchanged hashed /assets/* from a previous SW cache without hitting the network", async () => {
    const fetched: Array<string> = [];
    const { caches, runInstall } = loadWorker({
      version: "v2",
      precache: ["/app-shell", "/assets/same-hash.js", "/assets/new-hash.js"],
      fetchImpl: async (req) => {
        const path = new URL(req.url).pathname;
        fetched.push(path);
        if (path === "/app-shell") {
          return new Response("<!doctype html>shell-v2", {
            status: 200,
            headers: { "content-type": "text/html" },
          });
        }
        return new Response("export const fresh = 2;", {
          status: 200,
          headers: { "content-type": "application/javascript" },
        });
      },
    });

    const older = await caches.open("aqmoney-v1");
    await older.put(
      "https://aqmoney.app/assets/same-hash.js",
      new Response("export const reused = 1;", {
        status: 200,
        headers: { "content-type": "application/javascript" },
      }),
    );

    await runInstall();

    expect(fetched.sort()).toEqual(["/app-shell", "/assets/new-hash.js"]);
    const reused = caches.stores.get("aqmoney-v2")?.get("https://aqmoney.app/assets/same-hash.js");
    expect(await reused?.text()).toBe("export const reused = 1;");
  });
});
