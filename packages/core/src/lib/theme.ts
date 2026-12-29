import { createAtom } from "@tanstack/react-store";
import { z } from "zod/mini";

// The colour theme: the reader's stored choice, or the system's when they never chose one. The
// choice lives in localStorage, and syncs between devices if the reader asks (shared/settings-sync).
// Each app paints it: the web page's `dark` class (apps/web/src/lib/theme-paint.ts), the phone's appearance.

export const themePreferences = ["system", "dark", "light"] as const;
export type ThemePreference = (typeof themePreferences)[number];

// From before the rename to AqMoney; kept so the saved theme survives it.
export const THEME_KEY = "qaramoney-theme";
const preferenceSchema = z.enum(themePreferences);

function readPreference(): ThemePreference {
  try {
    const parsed = preferenceSchema.safeParse(localStorage.getItem(THEME_KEY));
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

export const themeAtom = createAtom<ThemePreference>(
  typeof window === "undefined" ? "system" : readPreference(),
);

export function changeTheme(preference: ThemePreference) {
  try {
    if (preference === "system") {
      localStorage.removeItem(THEME_KEY);
    } else {
      localStorage.setItem(THEME_KEY, preference);
    }
  } catch {
    // Not remembered, but the app still switches for this visit.
  }
  themeAtom.set(preference);
}
