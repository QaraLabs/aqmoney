import { cn } from "cn";

import { getLocale } from "#/shared/i18n/runtime.js";

// Screenshots of the demo in `public/landing/<locale>/<name>-<theme>.webp`: the whole Overview,
// and single cards of the app for the features, taken on the page's own colour (the card's
// surface replaced by the background) so they sit in the landing's outlined tiles without a
// second tone; `editor` keeps its surface, being a panel. They are taken from the running demo at
// 1440px and 2x in each language and theme; `design/screens/` keeps the English dark Overview the
// design file uses.
// The intrinsic sizes keep the page from shifting while they load.
const shots = {
  overview: [2112, 1320],
  phone: [600, 1298],
  savings: [2008, 1020],
  changes: [992, 960],
  networth: [912, 708],
  breakdown: [992, 880],
  trends: [992, 880],
  month: [992, 752],
  editor: [840, 880],
} as const;

type ShotName = keyof typeof shots;

interface LandingShotProps extends Omit<React.ComponentProps<"img">, "src" | "width" | "height"> {
  name: ShotName;
}

// One screenshot in the reader's language and theme. The server does not know the theme, so both
// are in the page and the theme class on <html> shows one; a lazy image that is not displayed is
// never fetched.
function LandingShot({ name, alt = "", className, ...props }: LandingShotProps) {
  const [width, height] = shots[name];
  const locale = getLocale();
  // shortcut: there are no Kazakh screenshots, so Kazakh shows the Russian ones; take them from the demo.
  const base = `/landing/${locale === "kk" ? "ru" : locale}/${name}`;
  const themes = [
    { theme: "dark", shown: "not-dark:hidden" },
    { theme: "light", shown: "dark:hidden" },
  ] as const;
  return themes.map(({ theme, shown }) => (
    <img
      key={theme}
      data-slot="landing-shot"
      src={`${base}-${theme}.webp`}
      width={width}
      height={height}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={cn("block h-auto max-w-full", shown, className)}
      {...props}
    />
  ));
}

export { LandingShot };
