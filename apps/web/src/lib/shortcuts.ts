import { defineAppHotkeys, useAppHotkeys, useFormatForDisplay } from "@tanstack/react-hotkeys";
import type { Hotkey, HotkeyChord, HotkeyPlatform } from "@tanstack/react-hotkeys";

import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useTouchPrimary } from "#/hooks/use-touch-primary.tsx";
import type { AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";

// The app's keyboard shortcuts in TanStack Hotkeys syntax: each is registered with `useHotkey`
// where its action lives, and the same value is shown next to the action (DESIGN.md,
// Principles 6).
//
// The screens are Option (Alt) and a digit, in the rail's order, which the reader can change. ⌘/Ctrl and a digit switch browser
// tabs, and Ctrl and a digit can switch Spaces on a Mac; Option or Alt and a digit is free in
// Chrome, Safari and Edge. The digit is matched by its physical key (`[Digit1]`), because on a Mac
// Option and 1 reports the character it types (¡), not 1. Like every Alt chord it is left to a
// focused text field, where Option and a digit types a character some layouts need (# on a British
// Mac, [ on a German one).

const chord = <const T extends Hotkey>(hotkey: T) => ({ hotkey });

/**
 * Every shortcut with its default. The reader reassigns them in Settings, so register and show the
 * app hotkey itself, never its `.hotkey`. The keys here are the ids their choices are saved under.
 */
export const shortcuts = defineAppHotkeys({
  // the screens, by place in the rail (`hooks/use-screens.ts`)
  screen1: chord("Alt+[Digit1]"),
  screen2: chord("Alt+[Digit2]"),
  screen3: chord("Alt+[Digit3]"),
  screen4: chord("Alt+[Digit4]"),
  screen5: chord("Alt+[Digit5]"),
  screen6: chord("Alt+[Digit6]"),
  screen7: chord("Alt+[Digit7]"),
  screen8: chord("Alt+[Digit8]"),
  screen9: chord("Alt+[Digit9]"),
  // Alt+0 belongs to Settings. The tenth screen can be assigned in Keyboard.
  screen10: { hotkey: null },
  palette: chord("Mod+K"),
  // with the screens: ⌘ and comma belongs to the browser's own settings
  settings: chord("Alt+[Digit0]"),
  syncNow: chord("Shift+S"),
  scanReceipt: chord("Shift+N"),
  // no keys until the reader gives them some
  categories: { hotkey: null },
  payees: { hotkey: null },
  switchTheme: { hotkey: null },
  newTransaction: chord("N"),
  search: chord("/"),
  // opens the first filter of the screen's filter bar
  filter: chord("F"),
  // Shift and a letter hides a group's balances. Savings keeps H, the first of these; the others
  // take their group's initial. A letter on a non-Latin layout matches by its key's position.
  hideAccounts: chord("Shift+A"),
  hideSavings: chord("Shift+H"),
  hideDebts: chord("Shift+D"),
  hideLoans: chord("Shift+L"),
  hideReserves: chord("Shift+R"),
  togglePanel: chord("Mod+B"),
  save: chord("Mod+Enter"),
  close: chord("Escape"),
  // the current row of a list
  moveDown: chord("J"),
  moveUp: chord("K"),
  // ticks the current row of a list for merging
  select: chord("X"),
  // ticks every row from the last one ticked to the current one
  selectRange: chord("Shift+X"),
  previousMonth: chord("ArrowLeft"),
  nextMonth: chord("ArrowRight"),
  // toggles Breakdown between expenses and income
  switchKind: chord("T"),
});

declare module "@tanstack/react-hotkeys" {
  interface Register {
    appHotkeys: typeof shortcuts;
  }
}

export const screenShortcuts = [
  shortcuts.screen1,
  shortcuts.screen2,
  shortcuts.screen3,
  shortcuts.screen4,
  shortcuts.screen5,
  shortcuts.screen6,
  shortcuts.screen7,
  shortcuts.screen8,
  shortcuts.screen9,
  shortcuts.screen10,
] as const;

// Options for the month (and year) steps. A focused control that moves with the arrow keys keeps
// them: ARIA widgets and fields are left alone by default, and a chart, which only prevents the
// key it moves its focus with, is skipped here.
export const monthStepOptions = { ignoreDefaultPrevented: true } as const;

export type Shortcut = (typeof shortcuts)[keyof typeof shortcuts];

/** The shortcut that hides or shows each account group's balances. */
export const hideGroupShortcut: Record<AccountGroup, Shortcut> = {
  accounts: shortcuts.hideAccounts,
  savings: shortcuts.hideSavings,
  debts: shortcuts.hideDebts,
  loans: shortcuts.hideLoans,
  reserves: shortcuts.hideReserves,
};

/**
 * A shortcut as key caps, one per key: symbols on a Mac (["⌥", "1"], ["⌘", "↵"]), names elsewhere
 * (["Alt", "1"], ["Ctrl", "Enter"]). The library writes Enter as ↵ everywhere; outside a Mac the
 * key is labelled Enter.
 */
export function shortcutCaps(
  shortcut: HotkeyChord,
  format: ReturnType<typeof useFormatForDisplay>,
  platform?: HotkeyPlatform,
): Array<string> {
  const parts = format(shortcut, { parts: true, platform });
  const mac = format("Mod+K", { parts: true, platform })[0] === "⌘";
  return mac ? parts : parts.map((part) => (part === "↵" ? "Enter" : part));
}

/** Whether this device has keys to press and room to name them. */
export function useShortcutsShown(): boolean {
  const touch = useTouchPrimary();
  const wide = useMediaQuery("(min-width: 640px)");
  return wide && !touch;
}

/**
 * Key caps for this platform, as `shortcutCaps` writes them. None on a touch-first device (a
 * phone, a tablet without a keyboard), where there is no key to press, and none in the phone
 * layout (below `sm`) whatever the device: there the caps only take room from labels.
 */
export function useShortcutCaps(): (shortcut: Shortcut) => Array<string> | undefined {
  const format = useFormatForDisplay();
  const effective = useAppHotkeys();
  const shown = useShortcutsShown();
  return (shortcut) => {
    const assigned = effective?.[shortcut.id];
    // an unassigned shortcut has no key to show
    const hotkey = assigned ? assigned.hotkey : shortcut.hotkey;
    // a string is one press: the recorder never records a sequence
    return !shown || typeof hotkey !== "string" ? undefined : shortcutCaps(hotkey, format);
  };
}
