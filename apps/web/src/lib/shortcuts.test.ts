import { formatForDisplay } from "@tanstack/react-hotkeys";
import { describe, expect, it } from "vite-plus/test";

import {
  hideGroupShortcut,
  screenShortcuts,
  shortcutCaps,
  shortcuts,
  type Shortcut,
} from "./shortcuts.ts";

describe("shortcuts", () => {
  it("gives every action its own keys", () => {
    const all = [...Object.values(shortcuts), ...screenShortcuts];
    expect(new Set(all).size).toBe(all.length);
  });

  it("hides each account group with Shift and a letter, Savings keeping H", () => {
    expect(hideGroupShortcut).toEqual({
      accounts: "Shift+A",
      savings: "Shift+H",
      debts: "Shift+D",
      loans: "Shift+L",
    });
  });

  it("writes one cap per key: symbols on a Mac, names elsewhere", () => {
    const caps = (shortcut: Shortcut, platform: "mac" | "windows" | "linux") =>
      shortcutCaps(shortcut, formatForDisplay, platform);
    expect(caps(screenShortcuts[0], "mac")).toEqual(["⌥", "1"]);
    expect(caps(screenShortcuts[5], "windows")).toEqual(["Alt", "6"]);
    expect(caps(shortcuts.save, "mac")).toEqual(["⌘", "↵"]);
    expect(caps(shortcuts.save, "linux")).toEqual(["Ctrl", "Enter"]);
    expect(caps(shortcuts.hideSavings, "windows")).toEqual(["Shift", "H"]);
    expect(caps(shortcuts.hideAccounts, "mac")).toEqual(["⇧", "A"]);
    expect(caps(shortcuts.palette, "mac")).toEqual(["⌘", "K"]);
  });
});
