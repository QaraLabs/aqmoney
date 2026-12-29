import { cn } from "cn";

import { getLocale } from "#/shared/i18n/runtime.js";

// The demo's own screens in `public/landing/<locale>/`, taken by scripts/capture-screenshots.ts: each
// on a laptop and, as `<name>-phone`, in the phone's layout, where the laptop's would be too small to
// read. All but the Overview are one card with nothing behind it, so they stand on the page itself. The
// sizes keep the page from shifting while they load.
const SIZES = {
  overview: { laptop: [2880, 1800], phone: [780, 1440] },
  budget: { laptop: [1360, 1140], phone: [716, 1140] },
  transactions: { laptop: [1360, 1104], phone: [716, 1104] },
  networth: { laptop: [1920, 800], phone: [716, 784] },
} as const;

// shortcut: there are no Kazakh screenshots, so Kazakh shows the Russian ones; take them from the demo.
const source = (name: string, theme: string) =>
  `/landing/${getLocale() === "kk" ? "ru" : getLocale()}/${name}-${theme}.webp`;

// The server does not know the theme, so both pictures are in the page and the theme class on <html>
// shows one; a lazy image that is not displayed is never fetched.
const THEMES = [
  { theme: "dark", shown: "not-dark:hidden" },
  { theme: "light", shown: "dark:hidden" },
] as const;

/** One of the app's screens, in the reader's language and theme. */
export function LandingShot({ name, alt }: { name: keyof typeof SIZES; alt: string }) {
  const { laptop, phone } = SIZES[name];
  return THEMES.map(({ theme, shown }) => (
    <picture key={theme} data-slot="landing-shot" className={cn("contents", shown)}>
      <source
        media="(max-width: 639px)"
        srcSet={source(`${name}-phone`, theme)}
        width={phone[0]}
        height={phone[1]}
      />
      <img
        src={source(name, theme)}
        width={laptop[0]}
        height={laptop[1]}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="block h-auto w-full"
      />
    </picture>
  ));
}
