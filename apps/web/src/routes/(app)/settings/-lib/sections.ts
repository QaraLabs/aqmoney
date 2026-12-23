/** Settings' sections, in the order of the list beside them; the first opens by default. */
export const SETTINGS_SECTIONS = [
  "appearance",
  "layout",
  "keyboard",
  "money",
  "sync",
  "files",
  "account",
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];
