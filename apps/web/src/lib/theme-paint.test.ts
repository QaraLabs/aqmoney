// @vitest-environment happy-dom
import { runInThisContext } from "node:vm";

import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { setLab } from "@aqmoney/core/lib/device-preferences.ts";
import { changeTheme } from "@aqmoney/core/lib/theme.ts";

import { paintTheme, themeScript } from "./theme-paint.ts";

paintTheme();

// A wide screen of a system that prefers dark, with a change listener the test can fire.
let systemDark = true;
let phone = false;
let notify = () => {};
beforeEach(() => {
  systemDark = true;
  phone = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("max-width") ? phone : systemDark;
    },
    addEventListener: (_type: string, listener: () => void) => {
      notify = listener;
    },
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  setLab("glass", false);
  localStorage.clear();
  document.documentElement.className = "";
  history.replaceState(null, "", "/");
});

const isDark = () => document.documentElement.classList.contains("dark");
const isGlass = () => document.documentElement.hasAttribute("data-glass");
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

test("the glass look is a phone's own, and a wide screen's while it is on in Labs", () => {
  history.replaceState(null, "", "/budget");
  runHeadScript();
  expect(isGlass()).toBe(false);

  setLab("glass", true);
  expect(isGlass()).toBe(true);
  document.documentElement.removeAttribute("data-glass");
  runHeadScript();
  expect(isGlass()).toBe(true);

  setLab("glass", false);
  expect(isGlass()).toBe(false);
  // the window got narrow
  phone = true;
  notify();
  expect(isGlass()).toBe(true);
});

test("the landing page never has the glass look", () => {
  phone = true;
  setLab("glass", true);
  runHeadScript();
  expect(isGlass()).toBe(false);
});
