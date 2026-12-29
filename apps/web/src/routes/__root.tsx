import { themeScript } from "#/lib/theme-paint.ts";
import {
  ClientOnly,
  HeadContent,
  Outlet,
  ScriptOnce,
  Scripts,
  createRootRouteWithContext,
  useMatch,
} from "@tanstack/react-router";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { useSelector } from "@tanstack/react-store";
import { useEffect } from "react";

import TanStackQueryDevtools from "../integrations/tanstack-query/devtools";

import { BootSkeleton } from "#/components/boot-skeleton.tsx";
import { Toaster } from "#/components/ui/toast.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { bootScript } from "#/lib/boot.ts";
import { characterKeyShortcuts, customShortcuts } from "@aqmoney/core/lib/device-preferences.ts";
import { focusModalityScript } from "#/lib/focus-modality.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { watchServiceWorker } from "#/lib/pwa.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { getLocale } from "@aqmoney/core/shared/i18n/runtime.js";
import type { Locale } from "@aqmoney/core/shared/i18n/runtime.js";

import appCss from "../styles.css?url";
import interLatin from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";

import type { QueryClient } from "@tanstack/react-query";

interface MyRouterContext {
  queryClient: QueryClient;
}

const manifestHref = (locale: Locale) =>
  locale === "en" ? "/manifest.webmanifest" : `/manifest.${locale}.webmanifest`;

export const Route = createRootRouteWithContext<MyRouterContext>()({
  head: () => ({
    meta: [
      {
        charSet: "utf8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      // The browser's bar follows the page's background (--background in styles.css), light or dark.
      { name: "theme-color", content: "#f4f4f2", media: "(prefers-color-scheme: light)" },
      { name: "theme-color", content: "#0b0b0c", media: "(prefers-color-scheme: dark)" },
      {
        title: m.app_name(),
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      // Every screen sets Latin text (digits included), so its Inter subset loads with the
      // stylesheet instead of after it.
      {
        rel: "preload",
        href: interLatin,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      // The .ico is for legacy browsers; `sizes` keeps Chrome from preferring it over the SVG.
      { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: manifestHref(getLocale()) },
    ],
  }),
  shellComponent: RootDocument,
  component: RootComponent,
});

// The build prerenders only this document as a static shell, and every app route renders in the
// browser. Holding the outlet until hydration keeps the client's first render identical to the
// shell, so React hydrates without a mismatch and no finance screen is ever rendered on a server.
// Until then the shell shows the boot skeleton, so the page is never blank while the scripts load.
// The landing page is the exception: the worker renders it for each request (src/server.ts), so
// its outlet is not held back.
function RootComponent() {
  const locale = useSelector(localeAtom);
  const characterKeys = useSelector(characterKeyShortcuts.atom);
  const custom = useSelector(customShortcuts.atom);
  const landing = useMatch({ from: "/", shouldThrow: false });
  const outlet = <Outlet key={locale} />;

  useEffect(() => {
    if (!landing) {
      watchServiceWorker();
    }
  }, [landing]);

  useEffect(() => {
    document.documentElement.lang = locale;
    // The app shell is served from a static file with the English manifest link.
    document.querySelector("link[rel=manifest]")?.setAttribute("href", manifestHref(locale));
  }, [locale]);

  // Message functions read the locale when they run, so a component shows a new language only
  // when it renders again, and memoized ones may not. Keying the outlet on the locale remounts
  // every route on a switch. Local UI state resets, which is acceptable for a rare action.
  // Single-key shortcuts (N, /, J, K, X, [ and ]) can be turned off in Settings (WCAG 2.1.4).
  return (
    <HotkeysProvider
      appHotkeys={shortcuts}
      customHotkeys={custom}
      onCustomHotkeysChange={customShortcuts.set}
      suspendCharacterKeys={!characterKeys}
    >
      {landing ? outlet : <ClientOnly fallback={<BootSkeleton />}>{outlet}</ClientOnly>}
    </HotkeysProvider>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    // The shell is prerendered once, in the base locale, and RootComponent sets the reader's
    // locale after hydration; the landing page is rendered in it. The theme and boot scripts set
    // the `dark` class and `data-boot` before first paint, so <html> differs from the rendered
    // markup on purpose.
    <html lang={getLocale()} suppressHydrationWarning>
      <head>
        <HeadContent />
        <ScriptOnce>{themeScript}</ScriptOnce>
        <ScriptOnce>{bootScript}</ScriptOnce>
        <ScriptOnce>{focusModalityScript}</ScriptOnce>
      </head>
      <body>
        {/* The tooltip provider lets neighbouring tooltips skip the hover delay; the toaster
            hosts every toast. */}
        <TooltipProvider>
          <Toaster>{children}</Toaster>
        </TooltipProvider>
        {/* Development only: the Vite plugin strips it from the build. The trigger stays
            hidden so it never sits on the app's own controls (Save, the rail, the bottom bar);
            Ctrl+~ opens the panel. */}
        <TanStackDevtools
          config={{
            triggerHidden: true,
          }}
          plugins={[
            {
              name: "Tanstack Router",
              render: <TanStackRouterDevtoolsPanel />,
            },
            TanStackQueryDevtools,
          ]}
        />
        <Scripts />
      </body>
    </html>
  );
}
