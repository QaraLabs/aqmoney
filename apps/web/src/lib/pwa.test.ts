// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  __test,
  applyUpdate,
  canAutoReload,
  holdReload,
  isChunkLoadError,
  recoverChunkLoadError,
} from "./pwa.ts";

function setBuildMeta(build: string | null) {
  document.head.querySelector('meta[name="app-build"]')?.remove();
  if (build === null) {
    return;
  }
  const meta = document.createElement("meta");
  meta.name = "app-build";
  meta.content = build;
  document.head.append(meta);
}

function fakeWorker(version: string | null, state: ServiceWorkerState = "activated") {
  const listeners = new Map<string, Set<EventListener>>();
  const messages: Array<unknown> = [];
  const worker = {
    state,
    messages,
    postMessage(data: unknown, transfer?: Array<Transferable>) {
      messages.push(data);
      if (data === "get-version") {
        const port = transfer?.[0];
        if (port && "postMessage" in port && typeof port.postMessage === "function") {
          port.postMessage(version);
        }
      }
    },
    addEventListener(type: "statechange", listener: EventListener) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    setState(next: ServiceWorkerState) {
      worker.state = next;
      for (const listener of listeners.get("statechange") ?? []) {
        listener(new Event("statechange"));
      }
    },
  };
  return worker;
}

describe("pwa release updates", () => {
  let reloads: number;

  beforeEach(() => {
    reloads = 0;
    sessionStorage.clear();
    document.body.innerHTML = "";
    setBuildMeta("build-v1");
    __test.reset(() => {
      reloads += 1;
    });
  });

  afterEach(() => {
    __test.reset();
    sessionStorage.clear();
    document.body.innerHTML = "";
    setBuildMeta(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reloads automatically once when a newer service worker takes over an idle tab", async () => {
    const worker = fakeWorker("build-v2");
    await __test.handleWorkerUpdate(worker, false);
    expect(reloads).toBe(1);
    expect(__test.updateReady.get()).toBe(false);

    // A second notification for the same version must not cause a reload loop.
    await __test.handleWorkerUpdate(worker, false);
    expect(reloads).toBe(1);
    expect(__test.updateReady.get()).toBe(true);
  });

  it("does not reload when the page is already running the new worker's build", async () => {
    setBuildMeta("build-v2");
    const worker = fakeWorker("build-v2", "installed");

    await __test.handleWorkerUpdate(worker, true);
    expect(reloads).toBe(0);
    expect(__test.updateReady.get()).toBe(false);
    expect(worker.messages).toContain("skip-waiting");

    await __test.handleWorkerUpdate(worker, false);
    expect(reloads).toBe(0);
    expect(__test.updateReady.get()).toBe(false);
  });

  it("defers reload and shows the banner while a dialog or input is active", async () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    expect(canAutoReload()).toBe(false);

    const worker = fakeWorker("build-v2");
    await __test.handleWorkerUpdate(worker, false);
    expect(reloads).toBe(0);
    expect(__test.updateReady.get()).toBe(true);

    applyUpdate();
    expect(reloads).toBe(1);
  });

  it("defers auto-reload when a form input has focus", () => {
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    expect(canAutoReload()).toBe(false);
    input.blur();
    expect(canAutoReload()).toBe(true);
  });

  it("waits while the reader has the data open, which a reload would lock", async () => {
    holdReload(true);
    await __test.handleWorkerUpdate(fakeWorker("build-v2"), false);
    expect(reloads).toBe(0);
    expect(__test.updateReady.get()).toBe(true);
    holdReload(false);
    expect(canAutoReload()).toBe(true);
  });

  it("activates a waiting update on request and reloads when it takes control", async () => {
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    const worker = fakeWorker("build-v2", "installed");

    await __test.handleWorkerUpdate(worker, true);
    expect(__test.updateReady.get()).toBe(true);
    expect(worker.messages).not.toContain("skip-waiting");

    applyUpdate();
    expect(worker.messages).toContain("skip-waiting");
    expect(reloads).toBe(0);

    worker.setState("activated");
    await __test.handleWorkerUpdate(worker, false);
    expect(reloads).toBe(1);
  });

  it("ignores a waiting update if the worker takes over before sending its version", async () => {
    const worker = fakeWorker("build-v2", "installed");
    const update = __test.handleWorkerUpdate(worker, true);
    worker.setState("activating");
    await update;
    expect(worker.messages).not.toContain("skip-waiting");
    expect(__test.updateReady.get()).toBe(false);
    expect(reloads).toBe(0);

    await __test.handleWorkerUpdate(worker, false);
    expect(reloads).toBe(1);
  });

  it("watches an already-installing worker so updates are never missed on startup", async () => {
    const controller = fakeWorker("build-v1", "activated");
    const installing = fakeWorker("build-v2", "installing");
    vi.stubGlobal("navigator", {
      onLine: true,
      serviceWorker: {
        controller,
        addEventListener: vi.fn(),
      },
    });
    const registration = {
      waiting: null,
      installing,
      addEventListener: vi.fn(),
      update: vi.fn().mockResolvedValue(undefined),
    };

    __test.watchRegistration(registration);
    installing.setState("installed");
    await vi.waitFor(() => {
      expect(installing.messages).toContain("skip-waiting");
    });
    expect(__test.updateReady.get()).toBe(false);
  });

  it("reloads once on vite:preloadError while online and ignores it offline", () => {
    vi.stubGlobal("navigator", { onLine: false });
    __test.attachGlobalWatchers();

    const offline = new Event("vite:preloadError", { cancelable: true });
    window.dispatchEvent(offline);
    expect(offline.defaultPrevented).toBe(false);
    expect(reloads).toBe(0);

    vi.stubGlobal("navigator", { onLine: true });

    const first = new Event("vite:preloadError", { cancelable: true });
    window.dispatchEvent(first);
    expect(first.defaultPrevented).toBe(true);
    expect(reloads).toBe(1);

    const second = new Event("vite:preloadError", { cancelable: true });
    window.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(false);
    expect(reloads).toBe(1);
  });

  it("detects dynamic import chunk errors and reloads once while online", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module"))).toBe(
      true,
    );
    expect(isChunkLoadError(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("error loading dynamically imported module"))).toBe(true);
    expect(isChunkLoadError(new Error("Something else broke"))).toBe(false);

    vi.stubGlobal("navigator", { onLine: false });
    expect(
      recoverChunkLoadError(new TypeError("Failed to fetch dynamically imported module")),
    ).toBe(false);
    expect(reloads).toBe(0);

    vi.stubGlobal("navigator", { onLine: true });
    expect(
      recoverChunkLoadError(new TypeError("Failed to fetch dynamically imported module")),
    ).toBe(true);
    expect(reloads).toBe(1);

    // Same build guard prevents reload loops if the error persists.
    expect(
      recoverChunkLoadError(new TypeError("Failed to fetch dynamically imported module")),
    ).toBe(false);
    expect(reloads).toBe(1);
  });
});
