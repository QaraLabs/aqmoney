import { expect, it } from "vite-plus/test";

import { kazakhDateFormat, kazakhRelativeFormat } from "./intl.ts";

// Node has the Kazakh data Chrome lacks, so it is the reference. CLDR versions differ in the kind
// of space they put around "ж." and dashes.
const plain = (text: string) => text.replaceAll(/\s/g, " ");
const options: Array<Intl.DateTimeFormatOptions> = [
  { month: "long" },
  { month: "short" },
  { month: "long", year: "numeric" },
  { month: "short", year: "2-digit" },
  { day: "numeric", month: "long" },
  { day: "numeric", month: "short" },
  { day: "numeric", month: "long", year: "numeric" },
  { day: "numeric", month: "short", year: "numeric" },
  { weekday: "long" },
  { dateStyle: "full" },
  { dateStyle: "long", timeStyle: "short" },
  { timeStyle: "short" },
];

it("writes Kazakh dates as CLDR does", () => {
  for (let month = 0; month < 12; month++) {
    const date = new Date(2026, month, month + 1, 9, 5);
    for (const option of options) {
      expect(kazakhDateFormat(option).format(date)).toBe(
        plain(new Intl.DateTimeFormat("kk", option).format(date)),
      );
    }
  }
});

it("writes Kazakh date ranges as CLDR does", () => {
  const ranges: Array<[Date, Date]> = [
    [new Date(2026, 10, 1), new Date(2026, 10, 5)],
    [new Date(2026, 10, 1), new Date(2026, 11, 12)],
    [new Date(2025, 11, 5), new Date(2026, 11, 12)],
  ];
  const used: Array<[Intl.DateTimeFormatOptions, Array<[Date, Date]>]> = [
    [{ month: "short" }, ranges.slice(1, 2)],
    [{ day: "numeric", month: "short" }, ranges],
    [{ day: "numeric", month: "short", year: "numeric" }, ranges],
  ];
  for (const [option, cases] of used) {
    for (const [from, to] of cases) {
      expect(kazakhDateFormat(option).formatRange(from, to)).toBe(
        plain(new Intl.DateTimeFormat("kk", option).formatRange(from, to)),
      );
    }
  }
});

it("writes Kazakh relative times as CLDR does", () => {
  const native = new Intl.RelativeTimeFormat("kk", { numeric: "auto" });
  for (const [value, unit] of [
    [0, "second"],
    [-3, "minute"],
    [2, "minute"],
    [-5, "hour"],
    [0, "day"],
    [-1, "day"],
    [-2, "day"],
    [-9, "day"],
  ] as const) {
    expect(kazakhRelativeFormat.format(value, unit)).toBe(native.format(value, unit));
  }
});
