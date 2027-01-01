import { PHONE_QUERY } from "#/hooks/use-phone.ts";
import { labs } from "@aqmoney/core/lib/device-preferences.ts";
import { THEME_KEY, themeAtom } from "@aqmoney/core/lib/theme.ts";

// What <html> carries for the stylesheet (`@custom-variant dark` and `glass` in styles.css): the
// `dark` class, and `data-glass` for the look of the iPhone app, which a phone always has and a wide
// screen once it is turned on in Settings, Labs. The landing page (`/`) keeps a look of its own. The
// browser's own bar takes the colour the page then has.

const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * Runs as an inline script in the document head, before the first paint of the prerendered
 * shell, so the page never flashes the wrong look. It also follows the system setting while the
 * stored choice is "system" and the window's width, reading storage on each change so a later choice
 * wins. Keep it in step with `paint` below; the theme test runs both.
 */
export const themeScript = `(function () {
  var dark = matchMedia(${JSON.stringify(DARK_QUERY)});
  var phone = matchMedia(${JSON.stringify(PHONE_QUERY)});
  var root = document.documentElement;
  var bar = document.createElement("meta");
  bar.name = "theme-color";
  document.head.append(bar);
  function stored(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function paint() {
    var theme = stored(${JSON.stringify(THEME_KEY)});
    root.classList.toggle("dark", theme === "dark" || (theme !== "light" && dark.matches));
    root.toggleAttribute("data-glass", location.pathname !== "/" && (phone.matches || /"glass"/.test(stored("qaramoney-labs"))));
    bar.content = getComputedStyle(root).backgroundColor;
  }
  paint();
  dark.addEventListener("change", paint);
  phone.addEventListener("change", paint);
})();`;

/** Called too where the address moves on from the landing page, or back to it. */
export function paint() {
  const root = document.documentElement;
  const theme = themeAtom.get();
  root.classList.toggle(
    "dark",
    theme === "dark" || (theme === "system" && matchMedia(DARK_QUERY).matches),
  );
  root.toggleAttribute(
    "data-glass",
    location.pathname !== "/" &&
      (matchMedia(PHONE_QUERY).matches || labs.atom.get().includes("glass")),
  );
  document
    .querySelector("meta[name=theme-color]")
    ?.setAttribute("content", getComputedStyle(root).backgroundColor);
}

/** Repaints the page whenever the reader, or another of their devices, picks a theme or the glass look. */
export function paintTheme() {
  themeAtom.subscribe(paint);
  labs.atom.subscribe(paint);
}
