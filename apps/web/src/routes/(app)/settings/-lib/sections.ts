/** Settings' sections, in the order of the list beside them; the first opens by default. */
export const SETTINGS_SECTIONS = [
  "appearance",
  "layout",
  "keyboard",
  "money",
  "sync",
  "files",
  "security",
  "account",
  "labs",
  "about",
] as const;

/** Sections with a route of their own, which keeps what is open or searched in them. */
export const SETTINGS_ROUTES = ["categories", "payees"] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number] | (typeof SETTINGS_ROUTES)[number];
