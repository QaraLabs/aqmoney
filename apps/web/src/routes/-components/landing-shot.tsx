import { cn } from "cn";

import { getLocale } from "#/shared/i18n/runtime.js";

// The demo's Overview in `public/landing/<locale>/`, taken by scripts/capture-screenshots.ts:
// `overview` on a laptop at its real size and `overview-phone` on a phone, where the laptop's would
// be too small to read. The intrinsic sizes keep the page from shifting while it loads.

// shortcut: there are no Kazakh screenshots, so Kazakh shows the Russian ones; take them from the demo.
const source = (name: string, theme: string) =>
  `/landing/${getLocale() === "kk" ? "ru" : getLocale()}/${name}-${theme}.webp`;

// The server does not know the theme, so both pictures are in the page and the theme class on <html>
// shows one; a lazy image that is not displayed is never fetched.
const THEMES = [
  { theme: "dark", shown: "not-dark:hidden" },
  { theme: "light", shown: "dark:hidden" },
] as const;

/** The app's Overview, in the reader's language and theme. */
export function LandingShot({ alt }: { alt: string }) {
  return THEMES.map(({ theme, shown }) => (
    <picture key={theme} data-slot="landing-shot" className={cn("contents", shown)}>
      <source
        media="(max-width: 639px)"
        srcSet={source("overview-phone", theme)}
        width={780}
        height={1200}
      />
      <img
        src={source("overview", theme)}
        width={1704}
        height={1080}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="block h-auto w-full"
      />
    </picture>
  ));
}
