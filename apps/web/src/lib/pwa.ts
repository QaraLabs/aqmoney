import { createAtom, useSelector } from "@tanstack/react-store";
import { useSyncExternalStore } from "react";

// What makes the app an installed one: the service worker (src/sw.js, built by vite.config.ts) that opens
// it offline, the prompt for a new version, and the browser's own install prompt. The landing page never
// registers the worker; only the app does, once a reader is in it.

/** A new build is installed and waiting for the reader to reload into it. */
const updateReady = createAtom(false);
let waiting: ServiceWorker | undefined;

interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: InstallPromptEvent;
  }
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

/** Registers the service worker (a production build only) and watches for a new version of it. */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.register("/sw.js").then((registration) => {
    // a worker that finishes installing while another one controls the page is an update; the very
    // first install has nothing to update from
    const announce = (worker: ServiceWorker | null) => {
      if (worker?.state === "installed" && navigator.serviceWorker.controller) {
        waiting = worker;
        updateReady.set(true);
      }
    };
    announce(registration.waiting);
    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      installing?.addEventListener("statechange", () => announce(installing));
    });
    // a phone app stays open for days, and the browser looks for a new worker only on a navigation
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void registration.update().catch(() => {});
    });
  });
}

/** Whether a new version is waiting. */
export const useUpdateReady = () => useSelector(updateReady);

/** Reloads into the waiting version: it takes over, and this tab then loads it. */
export function applyUpdate() {
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), {
    once: true,
  });
  waiting?.postMessage("skip-waiting");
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
  if (typeof caches === "undefined") return;
  await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
}
