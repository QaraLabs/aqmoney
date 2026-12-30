import { THEME_KEY, themeAtom } from "@aqmoney/core/lib/theme.ts";
import type { ThemePreference } from "@aqmoney/core/lib/theme.ts";

// The `dark` class on <html>, which the stylesheet reads (see `@custom-variant dark` in styles.css).

const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * Runs as an inline script in the document head, before the first paint of the prerendered
 * shell, so the page never flashes the wrong theme. It also follows the system setting while the
 * stored choice is "system", reading storage on each change so a later choice wins. Keep it in
 * step with `isDark` below; the theme test runs both.
 */
export const themeScript = `(function () {
  var media = matchMedia(${JSON.stringify(DARK_QUERY)});
  function apply() {
    var stored = null;
    try { stored = localStorage.getItem(${JSON.stringify(THEME_KEY)}); } catch (e) {}
    var dark = stored === "dark" || (stored !== "light" && media.matches);
    document.documentElement.classList.toggle("dark", dark);
  }
  apply();
  media.addEventListener("change", apply);
})();`;

const isDark = (preference: ThemePreference): boolean =>
  preference === "dark" || (preference === "system" && matchMedia(DARK_QUERY).matches);

/** Repaints the page whenever the reader, or another of their devices, picks a theme. */
export function paintTheme() {
  themeAtom.subscribe((preference) => {
    document.documentElement.classList.toggle("dark", isDark(preference));
  });
}
