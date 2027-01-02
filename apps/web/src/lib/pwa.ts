import { createAtom, useSelector } from "@tanstack/react-store";
import { useSyncExternalStore } from "react";

// What makes the app an installed one: the service worker (src/sw.js, built by vite.config.ts) that opens
// it offline, automatic release updates, and the browser's own install prompt. The landing page never
// registers the worker; only the app does, once a reader is in it.

const RELOAD_STORAGE_KEY = "aqmoney:reloaded-for";
const UPDATE_CHECK_COOLDOWN_MS = 10_000;
const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;
const WORKER_VERSION_TIMEOUT_MS = 1500;
const CHUNK_LOAD_ERROR =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i;

/** True when an error came from a lazy JS or CSS chunk that failed to load (e.g. after a deploy). */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return CHUNK_LOAD_ERROR.test(message);
}

/**
 * Reloads once while online to recover from a stale lazy chunk URL that failed to import. Returns
 * true when a reload was triggered.
 */
export function recoverChunkLoadError(error: unknown): boolean {
  if (!isChunkLoadError(error) || typeof navigator === "undefined" || !navigator.onLine) {
    return false;
  }
  const key = `preload:${currentBuildId() ?? "unknown"}`;
  return reloadOnce(key);
}

/** A new build is ready and waiting for the reader to reload (shown when an edit blocks auto-reload). */
const updateReady = createAtom(false);
let waiting: WorkerLike | undefined;
let pendingVersion: string | null = null;
let watcherAbort: AbortController | undefined;
let updateTimer: ReturnType<typeof setInterval> | undefined;
let activeRegistration: RegistrationLike | undefined;
let lastUpdateCheck = 0;
let hadControllerAtStart = false;
let userRequestedReload = false;
let watchedRegistrations = new WeakSet<RegistrationLike>();
let reloadPage = () => location.reload();

interface InstallPromptEvent extends Event {
  prompt(): Promise<{ readonly outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: InstallPromptEvent;
  }
}

interface WorkerLike {
  readonly state: ServiceWorkerState;
  postMessage(message: unknown, transfer?: Array<Transferable>): void;
  addEventListener(type: "statechange", listener: EventListener): void;
}

interface RegistrationLike {
  readonly waiting: WorkerLike | null;
  readonly installing: WorkerLike | null;
  addEventListener(type: "updatefound", listener: EventListener): void;
  update(): Promise<ServiceWorkerRegistration | void>;
}

// The browser offers installing once, as an event the page keeps until the reader asks for it; Chromium
// browsers send it, Safari does not (its Share menu installs). Heard from the moment this module loads.
const installPrompt = createAtom<InstallPromptEvent | null>(null);
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt.set(event);
  });
  window.addEventListener("appinstalled", () => installPrompt.set(null));
}

function currentBuildId(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  return document.querySelector('meta[name="app-build"]')?.getAttribute("content") || null;
}

/** The reader has the data open: a reload would lock it (shared/lock). */
let held = false;
export const holdReload = (on: boolean): void => {
  held = on;
};

/** Whether a reload brings the page back: without a network only the service worker can. */
export const canReload = (): boolean =>
  navigator.onLine || Boolean(navigator.serviceWorker?.controller);

/** True when reloading would not lock the app, nor interrupt an open dialog/sheet or an active text input. */
export function canAutoReload(): boolean {
  if (held) {
    return false;
  }
  if (typeof document === "undefined") {
    return true;
  }
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
    return false;
  }
  const active = document.activeElement;
  if (
    active?.matches("input, textarea, select") ||
    (active && "isContentEditable" in active && active.isContentEditable)
  ) {
    return false;
  }
  return true;
}

function reloadOnce(key: string, beforeReload?: () => void): boolean {
  try {
    if (sessionStorage.getItem(RELOAD_STORAGE_KEY) === key) {
      return false;
    }
    sessionStorage.setItem(RELOAD_STORAGE_KEY, key);
  } catch {
    // Blocked storage: fall back to the manual banner rather than risking a reload loop.
    return false;
  }
  beforeReload?.();
  reloadPage();
  return true;
}

function askWorkerVersion(worker: WorkerLike): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof MessageChannel === "undefined") {
      resolve(null);
      return;
    }
    const channel = new MessageChannel();
    const finish = (value: string | null) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), WORKER_VERSION_TIMEOUT_MS);
    channel.port1.onmessage = (event) => {
      finish(typeof event.data === "string" ? event.data : null);
    };
    try {
      worker.postMessage("get-version", [channel.port2]);
    } catch {
      finish(null);
    }
  });
}

async function handleWorkerUpdate(worker: WorkerLike, isWaiting: boolean) {
  const swVersion = await askWorkerVersion(worker);
  // The worker may have taken control while answering. The controllerchange handler owns it then.
  if (isWaiting && worker.state !== "installed") {
    return;
  }

  const build = currentBuildId();
  if (swVersion && build && swVersion === build) {
    // Already running this build (e.g. network-first navigation just loaded it): let a waiting
    // worker take over silently without reloading.
    if (isWaiting) {
      worker.postMessage("skip-waiting");
    }
    return;
  }
  if (!swVersion && !hadControllerAtStart) {
    return;
  }

  if (isWaiting) {
    waiting = worker;
    if (canAutoReload()) {
      worker.postMessage("skip-waiting");
    } else {
      updateReady.set(true);
    }
    return;
  }

  waiting = undefined;
  const updateKey = swVersion ?? "update";
  pendingVersion = updateKey;
  if (userRequestedReload) {
    userRequestedReload = false;
    reloadPage();
    return;
  }
  if (canAutoReload() && reloadOnce(updateKey)) {
    return;
  }
  updateReady.set(true);
}

function checkForUpdate(force = false) {
  if (!activeRegistration || !navigator.onLine) {
    return;
  }
  const now = Date.now();
  if (!force && now - lastUpdateCheck < UPDATE_CHECK_COOLDOWN_MS) {
    return;
  }
  lastUpdateCheck = now;
  void activeRegistration.update().catch(() => {});
}

function attachGlobalWatchers() {
  if (watcherAbort || typeof window === "undefined") {
    return;
  }
  watcherAbort = new AbortController();
  const { signal } = watcherAbort;

  // Recover from a stale lazy chunk URL if a deploy replaced assets while this tab stayed open.
  window.addEventListener(
    "vite:preloadError",
    (event) => {
      if (!navigator.onLine) {
        return;
      }
      const key = `preload:${currentBuildId() ?? "unknown"}`;
      reloadOnce(key, () => event.preventDefault());
    },
    { signal },
  );

  if (!("serviceWorker" in navigator)) {
    return;
  }
  hadControllerAtStart = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener(
    "controllerchange",
    () => {
      const controller = navigator.serviceWorker.controller;
      if (!controller) {
        return;
      }
      void handleWorkerUpdate(controller, false);
    },
    { signal },
  );

  // A phone PWA stays open for days; check on return, window focus, reconnect, bfcache restore,
  // and periodically while visible.
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.visibilityState !== "visible") {
        return;
      }
      if (updateReady.get() && canAutoReload()) {
        if (waiting?.state === "installed") {
          applyUpdate();
          return;
        }
        if (pendingVersion && reloadOnce(pendingVersion)) {
          return;
        }
      }
      checkForUpdate();
    },
    { signal },
  );
  window.addEventListener("focus", () => checkForUpdate(), { signal });
  window.addEventListener("online", () => checkForUpdate(true), { signal });
  window.addEventListener(
    "pageshow",
    (event) => {
      if (event.persisted) {
        checkForUpdate(true);
      }
    },
    { signal },
  );
  updateTimer = setInterval(() => {
    if (document.visibilityState === "visible") {
      checkForUpdate();
    }
  }, UPDATE_CHECK_INTERVAL_MS);
}

const watchInstalling = (worker: WorkerLike | null) => {
  if (!worker) {
    return;
  }
  const onStateChange = () => {
    if (worker.state === "installed" && navigator.serviceWorker.controller) {
      void handleWorkerUpdate(worker, true);
    }
  };
  if (worker.state === "installed") {
    onStateChange();
  } else {
    worker.addEventListener("statechange", onStateChange);
  }
};

function watchRegistration(registration: RegistrationLike) {
  activeRegistration = registration;
  if (watchedRegistrations.has(registration)) {
    return;
  }
  watchedRegistrations.add(registration);

  if (registration.waiting && navigator.serviceWorker.controller) {
    void handleWorkerUpdate(registration.waiting, true);
  }
  watchInstalling(registration.installing);
  registration.addEventListener("updatefound", () => {
    watchInstalling(registration.installing);
  });
}

/**
 * Watches for release updates on any already-registered service worker and recovers from stale
 * chunk preloads, without registering a worker for visitors who have not entered the app.
 */
export function watchServiceWorker() {
  if (!import.meta.env.PROD) {
    return;
  }
  attachGlobalWatchers();
  if (!("serviceWorker" in navigator)) {
    return;
  }
  void navigator.serviceWorker.getRegistration().then((registration) => {
    if (!registration) {
      return;
    }
    watchRegistration(registration);
    checkForUpdate();
  });
}

/** Registers the service worker (a production build only) and watches for a new version of it. */
export function registerServiceWorker() {
  if (!import.meta.env.PROD) {
    return;
  }
  attachGlobalWatchers();
  if (!("serviceWorker" in navigator)) {
    return;
  }
  void navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .then((registration) => {
      watchRegistration(registration);
      checkForUpdate(true);
    });
}

/** Whether a new version is waiting for a manual reload (because an edit blocked auto-reload). */
export const useUpdateReady = () => useSelector(updateReady);

/** Reloads into the new version, activating a waiting worker first if one has not taken over yet. */
export function applyUpdate() {
  if (waiting?.state === "installed") {
    userRequestedReload = true;
    waiting.postMessage("skip-waiting");
    return;
  }
  reloadPage();
}

/** The install prompt the browser offered, to start with `install`; null where there is none to give. */
export const useInstallPrompt = () => useSelector(installPrompt);

export async function install(event: InstallPromptEvent) {
  installPrompt.set(null);
  await event.prompt();
}

/** The browser's own sense of being offline: false only when it knows there is no network. */
export function useOnline() {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener("online", notify);
      window.addEventListener("offline", notify);
      return () => {
        window.removeEventListener("online", notify);
        window.removeEventListener("offline", notify);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

/**
 * Deletes what the service worker cached. It holds only the app's static files, never finance data, but
 * signing out leaves nothing of this app on the device; the worker fills it again with what the page asks for.
 */
export async function clearCaches() {
  if (typeof caches === "undefined") {
    return;
  }
  await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
}

/** Internal hooks for unit tests. */
export const __test = {
  attachGlobalWatchers,
  handleWorkerUpdate,
  watchRegistration,
  updateReady,
  reset(reload: () => void = () => location.reload()) {
    watcherAbort?.abort();
    watcherAbort = undefined;
    if (updateTimer !== undefined) {
      clearInterval(updateTimer);
      updateTimer = undefined;
    }
    updateReady.set(false);
    waiting = undefined;
    pendingVersion = null;
    activeRegistration = undefined;
    lastUpdateCheck = 0;
    hadControllerAtStart = false;
    userRequestedReload = false;
    watchedRegistrations = new WeakSet();
    reloadPage = reload;
  },
};
