import { cn } from "cn";

import { getLocale } from "#/shared/i18n/runtime.js";

// Screenshots of the demo in `public/landing/<locale>/<name>-<theme>.webp`, taken by
// scripts/capture-screenshots.ts: the app's main screens in one window, as `<name>` on a laptop and
// `<name>-phone` on a phone, where the laptop's would be too small to read.
// The intrinsic sizes keep the page from shifting while they load.
const SIZES = { laptop: [1704, 1080], phone: [780, 1200] } as const;

export type Screen = "overview" | "breakdown" | "budget" | "schedule" | "networth" | "transactions";

// shortcut: there are no Kazakh screenshots, so Kazakh shows the Russian ones; take them from the demo.
const source = (name: string, theme: string) =>
  `/landing/${getLocale() === "kk" ? "ru" : getLocale()}/${name}-${theme}.webp`;

// The server does not know the theme, so both pictures are in the page and the theme class on <html>
// shows one; a lazy image that is not displayed is never fetched.
const THEMES = [
  { theme: "dark", shown: "not-dark:hidden" },
  { theme: "light", shown: "dark:hidden" },
] as const;

/** One screen of the app, in the reader's language and theme. */
export function LandingShot({ screen, alt }: { screen: Screen; alt: string }) {
  return THEMES.map(({ theme, shown }) => (
    <picture key={theme} data-slot="landing-shot" className={cn("contents", shown)}>
      <source
        media="(max-width: 639px)"
        srcSet={source(`${screen}-phone`, theme)}
        width={SIZES.phone[0]}
        height={SIZES.phone[1]}
      />
      <img
        src={source(screen, theme)}
        width={SIZES.laptop[0]}
        height={SIZES.laptop[1]}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="block h-auto w-full"
      />
    </picture>
  ));
}
