import "./platform.ts";
import { IoWarning } from "react-icons/io5";
import { createRouter as createTanStackRouter, useRouter } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useEffect } from "react";
import { routeTree } from "./routeTree.gen";

import { QueryClientProvider } from "@tanstack/react-query";
import { Alert, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { getContext } from "./integrations/tanstack-query/root-provider";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { createAppHistory } from "./lib/navigation";
import { applyUpdate, isChunkLoadError, recoverChunkLoadError } from "./lib/pwa";

export function getRouter() {
  const context = getContext();

  // Whether the navigation being rendered moved to another screen (not just its search params).
  let screenChanged = true;

  const router = createTanStackRouter({
    routeTree,
    context,
    // the push, replace and back policy of lib/navigation.ts; the server keeps a memory history
    history: typeof window === "undefined" ? undefined : createAppHistory(),
    // Scroll positions are kept per history entry, so Back and Forward return each scroller (the
    // screen's Page, the transaction list, the accounts panel) to where that entry left it. A
    // screen reached anew starts at the top; a change of its own search params (a filter, the
    // month, an opened detail) leaves the page where it is.
    scrollRestoration: true,
    scrollToTopSelectors: [
      () => (screenChanged ? document.querySelector("[data-slot=page]") : null),
    ],
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: RouteFailure,
    // App pages never render on the server, so there is no query state to dehydrate; the router
    // only provides the client to the hooks.
    Wrap: ({ children }) => (
      <QueryClientProvider client={context.queryClient}>{children}</QueryClientProvider>
    ),
  });
  router.subscribe("onBeforeLoad", (event) => {
    screenChanged = event.pathChanged;
  });
  // The routes' `head` writes the page title in the reader's language: a switch writes it again.
  let titled = localeAtom.get();
  localeAtom.subscribe((locale) => {
    if (locale === titled) {
      return;
    }
    titled = locale;
    void router.invalidate();
  });

  return router;
}

function RouteFailure({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const chunkError = isChunkLoadError(error);
  useEffect(() => {
    if (chunkError) {
      recoverChunkLoadError(error);
    }
  }, [chunkError, error]);

  // A failed ES module import stays cached as failed in the browser's module map for the lifetime
  // of the page, so `router.invalidate()` cannot recover it; reload into the latest build instead.
  const retry = () => {
    if (chunkError) {
      applyUpdate();
      return;
    }
    reset();
    void router.invalidate();
  };

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-start gap-3 p-4">
      <Alert variant="destructive">
        <IoWarning />
        <AlertTitle>{m.region_error_title()}</AlertTitle>
      </Alert>
      <Button size="sm" variant="outline" onClick={retry}>
        {m.retry()}
      </Button>
    </div>
  );
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
