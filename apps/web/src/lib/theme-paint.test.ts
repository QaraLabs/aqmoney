// @vitest-environment happy-dom
import { runInThisContext } from "node:vm";

import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { changeTheme } from "@aqmoney/core/lib/theme.ts";

import { paintTheme, themeScript } from "./theme-paint.ts";

paintTheme();

// A system that prefers dark, with a change listener the test can fire.
let systemDark = true;
let notify = () => {};
beforeEach(() => {
  systemDark = true;
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return systemDark;
    },
    addEventListener: (_type: string, listener: () => void) => {
      notify = listener;
    },
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.className = "";
});

const isDark = () => document.documentElement.classList.contains("dark");
// Runs the exact string the document head inlines. happy-dom does not run inline scripts.
const runHeadScript = () => {
  runInThisContext(themeScript);
};

test("the head script follows the system until the reader picks a theme", () => {
  runHeadScript();
  expect(isDark()).toBe(true);

  systemDark = false;
  notify();
  expect(isDark()).toBe(false);

  changeTheme("dark");
  expect(isDark()).toBe(true);
  // A stored choice outlives a change of the system setting.
  notify();
  expect(isDark()).toBe(true);
});

test("a stored light theme wins over a dark system on the next load", () => {
  changeTheme("light");
  document.documentElement.className = "";
  runHeadScript();
  expect(isDark()).toBe(false);

  changeTheme("system");
  expect(localStorage.length).toBe(0);
  expect(isDark()).toBe(true);
});
