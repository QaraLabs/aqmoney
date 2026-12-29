import { formatForDisplay } from "@tanstack/react-hotkeys";
import { describe, expect, it } from "vite-plus/test";

import { hideGroupShortcut, screenShortcuts, shortcutCaps, shortcuts } from "./shortcuts.ts";
import type { Shortcut } from "./shortcuts.ts";

const caps = (shortcut: Shortcut, platform: "mac" | "windows" | "linux") =>
  shortcutCaps(shortcut.defaultHotkey!, formatForDisplay, platform);

describe("shortcuts", () => {
  it("gives every action its own keys", () => {
    const all = Object.values(shortcuts).flatMap(({ hotkey }) => hotkey ?? []);
    expect(new Set(all).size).toBe(all.length);
  });

  it("hides each account group with Shift and a letter, Savings keeping H", () => {
    const keys = Object.entries(hideGroupShortcut).map(([group, { hotkey }]) => [group, hotkey]);
    expect(Object.fromEntries(keys)).toEqual({
      accounts: "Shift+A",
      savings: "Shift+H",
      debts: "Shift+D",
      loans: "Shift+L",
      reserves: "Shift+R",
    });
  });

  it("writes one cap per key: symbols on a Mac, names elsewhere", () => {
    expect(caps(screenShortcuts[0], "mac")).toEqual(["⌥", "1"]);
    expect(caps(screenShortcuts[4], "windows")).toEqual(["Alt", "5"]);
    expect(caps(shortcuts.save, "mac")).toEqual(["⌘", "↵"]);
    expect(caps(shortcuts.save, "linux")).toEqual(["Ctrl", "Enter"]);
    expect(caps(shortcuts.hideSavings, "windows")).toEqual(["Shift", "H"]);
    expect(caps(shortcuts.hideAccounts, "mac")).toEqual(["⇧", "A"]);
    expect(caps(shortcuts.palette, "mac")).toEqual(["⌘", "K"]);
  });
});
