import { useSelector } from "@tanstack/react-store";
import { useEffect } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";

import { themeAtom } from "@aqmoney/core/lib/theme.ts";

import { resolveColor } from "./color.ts";
import type { CssPalette } from "./color.ts";

/** iOS 26 and later draw bars, sheets and controls in glass. */
export const GLASS = Number.parseInt(String(Platform.Version), 10) >= 26;

// The greys are the ones iOS paints its own screens with, so the app and the system's bars, sheets and menus are
// one; the colours that mean something are DESIGN.md's tokens, as apps/web/src/styles.css has them.

const light = {
  /** A page of grouped lists, and a sheet of them. */
  background: "#f2f2f7",
  sheet: "#f2f2f7",
  /** What lists and forms stand on. */
  surface: "#ffffff",
  sheetCell: "#ffffff",
  /** A quiet fill: it is see-through, so it holds over both. */
  raised: "#7676801f",
  /** Where text is typed. */
  field: "#ffffff",
  high: "#ffffff",
  /** What floats over a list where there is no glass. */
  float: "#fffffff5",
  selected: "#d1d1d6",
  /** The chosen one of a few, on `raised`. */
  thumb: "#ffffff",
  outline: "#3c3c434a",
  outlineStrong: "#c6c6c8",
  keyboard: "#d1d3d9",
  key: "#ffffff",
  keyDark: "#abb0ba",
  text: "#000000",
  muted: "#6c6c70",
  faint: "#aeaeb2",
  primary: "#111113",
  onPrimary: "#ffffff",
  income: "#1f9d63",
  negative: "#d93f36",
  caution: "#b7820f",
  savings: "#b7820f",
  transfer: "#3b7cc0",
  brand: "#e9b949",
  onBrand: "#0b0b0c",
  scrim: "#11111352",
  wash: "#0000000d",
};

export type Colors = typeof light;

const dark: Colors = {
  background: "#000000",
  sheet: "#1c1c1e",
  surface: "#1c1c1e",
  sheetCell: "#2c2c2e",
  raised: "#7676803d",
  field: "#7676803d",
  high: "#2c2c2e",
  float: "#242426f5",
  selected: "#3a3a3c",
  thumb: "#636366",
  outline: "#54545899",
  outlineStrong: "#48484a",
  keyboard: "#1c1c1e",
  key: "#4a4a4c",
  keyDark: "#2c2c2e",
  text: "#ffffff",
  muted: "#98989f",
  faint: "#636366",
  primary: "#ffffff",
  onPrimary: "#000000",
  income: "#4cc38a",
  negative: "#f2685f",
  caution: "#e9b949",
  savings: "#e9b949",
  transfer: "#6fa8dc",
  brand: "#e9b949",
  onBrand: "#0b0b0c",
  scrim: "#000000a3",
  wash: "#ffffff14",
};

const css = (
  colors: Colors,
  categories: ReadonlyArray<string>,
  charts: ReadonlyArray<string>,
  categoryLightness: CssPalette["categoryLightness"],
): CssPalette => ({
  categoryLightness,
  variables: {
    card: colors.surface,
    surface: colors.surface,
    "on-surface": colors.text,
    "on-surface-faint": colors.faint,
    income: colors.income,
    "chart-5": colors.faint,
    ...Object.fromEntries(categories.map((color, i) => [`category-${i + 1}`, color])),
    ...Object.fromEntries(charts.map((color, i) => [`chart-${i + 1}`, color])),
  },
});

// chart-1 to chart-4 are the ink at 80, 55, 35 and 20 percent over the surface
const LIGHT = {
  dark: false,
  ...light,
  css: css(
    light,
    ["#23945f", "#2f78c4", "#a8800f", "#c9602b", "#7457c9", "#c04a7e", "#18898a", "#c9443c"],
    ["#414142", "#7c7c7d", "#acacac", "#cfcfd0"],
    [0, 0.65],
  ),
};
const DARK = {
  dark: true,
  ...dark,
  css: css(
    dark,
    ["#5bc489", "#5da9e9", "#e8c15a", "#ef8c5a", "#a68beb", "#e57ba8", "#4cc1c1", "#ee6b63"],
    ["#c1c1c0", "#8b8b8b", "#5f5f60", "#3f3f40"],
    [0.7, 1],
  ),
};

export type Theme = typeof LIGHT;

export const useTheme = (): Theme => (useColorScheme() === "dark" ? DARK : LIGHT);

const resolved = new Map<string, string>();

/** A colour packages/core names in CSS, for the theme in use. */
export function cssColor(color: string, theme: Theme): string {
  const key = `${theme.dark} ${color}`;
  let hex = resolved.get(key);
  if (hex === undefined) {
    hex = resolveColor(color, theme.css);
    resolved.set(key, hex);
  }
  return hex;
}

/** Applies the reader's theme to the whole app, the system's own sheets, menus and keyboard with it. */
export function useApplyTheme() {
  const preference = useSelector(themeAtom);
  useEffect(() => {
    Appearance.setColorScheme(preference === "system" ? "unspecified" : preference);
  }, [preference]);
}
