import { createAtom } from "@tanstack/react-store";
import { z } from "zod/mini";

// The colour theme: the reader's stored choice, or the system's when they never chose one. The
// choice lives in localStorage, and syncs between devices if the reader asks (shared/settings-sync). The `dark` class on <html> is what the
// stylesheet reads (see `@custom-variant dark` in styles.css).

export const themePreferences = ["system", "dark", "light"] as const;
export type ThemePreference = (typeof themePreferences)[number];

// From before the rename to AqMoney; kept so the saved theme survives it.
const STORAGE_KEY = "qaramoney-theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";
const preferenceSchema = z.enum(themePreferences);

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
    try { stored = localStorage.getItem(${JSON.stringify(STORAGE_KEY)}); } catch (e) {}
    var dark = stored === "dark" || (stored !== "light" && media.matches);
    document.documentElement.classList.toggle("dark", dark);
  }
  apply();
  media.addEventListener("change", apply);
})();`;

function readPreference(): ThemePreference {
  try {
    const parsed = preferenceSchema.safeParse(localStorage.getItem(STORAGE_KEY));
    return parsed.success ? parsed.data : "system";
  } catch {
    // Storage can be blocked (private modes, site settings). The system theme still applies.
    return "system";
  }
}

/** The theme picked on this device; undefined while it follows the system without having picked. */
export function storedTheme(): ThemePreference | undefined {
  const preference = readPreference();
  return preference === "system" ? undefined : preference;
}

function isDark(preference: ThemePreference): boolean {
  return preference === "dark" || (preference === "system" && matchMedia(DARK_QUERY).matches);
}

export const themeAtom = createAtom<ThemePreference>(
  typeof window === "undefined" ? "system" : readPreference(),
);

export function changeTheme(preference: ThemePreference) {
  try {
    if (preference === "system") {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, preference);
    }
  } catch {
    // Not remembered, but the page still switches for this visit.
  }
  document.documentElement.classList.toggle("dark", isDark(preference));
  themeAtom.set(preference);
}
