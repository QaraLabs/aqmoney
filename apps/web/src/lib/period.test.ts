import { describe, expect, it } from "vite-plus/test";
import { z } from "zod/mini";

import { monthSchema } from "./month";
import {
  formatDateRange,
  monthToSearch,
  periodFromSearch,
  periodSearchSchema,
  periodToSearch,
  rangeDays,
  resolvePeriod,
  stepPeriod,
  stepRange,
} from "./period";
import type { Period, PeriodPreset } from "./period";

const TODAY = "2026-12-02";
const day = { today: TODAY, first: null };
const month = { today: TODAY, first: null, unit: "month" } as const;

describe("presets", () => {
  it("roll back from today by the day: the opening balance is read on the same date back", () => {
    expect(resolvePeriod("1y", day)).toEqual({ from: "2025-12-03", to: "2026-12-03" });
    expect(resolvePeriod("3m", day)).toEqual({ from: "2026-09-03", to: "2026-12-03" });
    expect(resolvePeriod("1m", { today: "2026-01-15", first: null })).toEqual({
      from: "2025-12-16",
      to: "2026-01-16",
    });
    expect(resolvePeriod("3y", day).from).toBe("2023-12-03");
  });

  it("clamp to the shorter month", () => {
    expect(resolvePeriod("1m", { today: "2026-03-31", first: null }).from).toBe("2026-03-01");
  });

  it("roll back by whole calendar months, this one included, when counted in months", () => {
    expect(resolvePeriod("1y", month)).toEqual({ from: "2026-01-01", to: "2026-12-03" });
    expect(resolvePeriod("3y", month)).toEqual({ from: "2024-01-01", to: "2026-12-03" });
    expect(resolvePeriod("1m", month).from).toBe("2026-12-01");
  });

  it("open each month on the user's month start day", () => {
    // 3 Dec falls in the month that opened on 25 Nov
    expect(resolvePeriod("3m", { ...month, startDay: 25 }).from).toBe("2026-09-25");
    expect(resolvePeriod("all", { ...month, first: "2024-05-10", startDay: 25 }).from).toBe(
      "2024-04-25",
    );
  });

  it("open YTD on 1 January and take last year whole", () => {
    expect(resolvePeriod("ytd", day)).toEqual({ from: "2026-01-01", to: "2026-12-03" });
    expect(resolvePeriod("last-year", day)).toEqual({ from: "2025-01-01", to: "2026-01-01" });
    expect(resolvePeriod("last-year", month)).toEqual({ from: "2025-01-01", to: "2026-01-01" });
  });

  it("take today or yesterday whole, this month to today, and last month whole", () => {
    expect(resolvePeriod("today", day)).toEqual({ from: TODAY, to: "2026-12-03" });
    expect(resolvePeriod("yesterday", day)).toEqual({ from: "2026-12-01", to: TODAY });
    expect(resolvePeriod("month", day)).toEqual({ from: "2026-12-01", to: "2026-12-03" });
    expect(resolvePeriod("last-month", day)).toEqual({ from: "2026-11-01", to: "2026-12-01" });
    // 2 Dec falls in the month that opened on 25 Nov
    expect(resolvePeriod("month", { ...day, startDay: 25 }).from).toBe("2026-11-25");
    expect(resolvePeriod("last-month", { ...day, startDay: 25 })).toEqual({
      from: "2026-10-25",
      to: "2026-11-25",
    });
  });

  it("start All on the first date with data, its month by month, else today", () => {
    expect(resolvePeriod("all", { ...day, first: "2024-05-10" }).from).toBe("2024-05-10");
    expect(resolvePeriod("all", { ...month, first: "2024-05-10" }).from).toBe("2024-05-01");
    expect(resolvePeriod("all", day)).toEqual({ from: TODAY, to: "2026-12-03" });
  });
});

describe("picked days", () => {
  const first = "2024-05-10";

  it("end the day after the last one: inclusive days, exclusive end", () => {
    const range = resolvePeriod({ first: "2026-01-01", last: "2026-06-30" }, { ...day, first });
    expect(range).toEqual({ from: "2026-01-01", to: "2026-07-01" });
    expect(rangeDays(range)).toEqual({ first: "2026-01-01", last: "2026-06-30" });
  });

  it("make a one-day range of a single day and cross a year boundary", () => {
    expect(resolvePeriod({ first: "2026-03-05", last: "2026-03-05" }, day)).toEqual({
      from: "2026-03-05",
      to: "2026-03-06",
    });
    expect(resolvePeriod({ first: "2025-12-28", last: "2026-01-03" }, day)).toEqual({
      from: "2025-12-28",
      to: "2026-01-04",
    });
  });

  it("are cut to the first date with data and to today", () => {
    expect(resolvePeriod({ first: "2020-01-01", last: "2030-01-01" }, { ...day, first })).toEqual({
      from: first,
      to: "2026-12-03",
    });
  });

  it("shrink to the nearest day when wholly outside", () => {
    expect(resolvePeriod({ first: "2020-01-01", last: "2020-02-01" }, { ...day, first })).toEqual({
      from: first,
      to: "2024-05-11",
    });
  });
});

describe("a month as days", () => {
  it("names the month's first and last day, by the user's month start", () => {
    const december = monthSchema.parse("2026-12");
    expect(monthToSearch(december, 1)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthToSearch(december, 25)).toEqual({ from: "2026-12-25", to: "2027-01-24" });
  });
});

describe("the URL", () => {
  const schema = z.object(periodSearchSchema);
  const presets: Array<PeriodPreset> = ["1m", "3m", "ytd", "1y", "last-year", "all"];
  const read = (raw: Record<string, string>) =>
    periodFromSearch(schema.parse(raw), { presets, fallback: "1y", today: TODAY });

  it("reads a preset in any case, so the old 1Y and All links keep their meaning", () => {
    expect(read({ period: "1Y" })).toBe("1y");
    expect(read({ period: "All" })).toBe("all");
    expect(read({ period: "ytd" })).toBe("ytd");
  });

  it("falls back to the default for a preset the screen does not offer, or none", () => {
    expect(read({ period: "3y" })).toBe("1y");
    expect(read({ period: "soon" })).toBe("1y");
    expect(read({})).toBe("1y");
  });

  it("reads days, swapping a reversed pair, over a preset", () => {
    expect(read({ from: "2026-01-01", to: "2026-06-30", period: "3m" })).toEqual({
      first: "2026-01-01",
      last: "2026-06-30",
    });
    expect(read({ from: "2026-06-30", to: "2026-01-01" })).toEqual({
      first: "2026-01-01",
      last: "2026-06-30",
    });
  });

  it("ignores days that are not dates, a lone end, and a span that starts after today", () => {
    expect(read({ from: "2026-02-30", to: "2026-03-10" })).toBe("1y");
    expect(read({ from: "yesterday", to: "2026-03-10" })).toBe("1y");
    expect(read({ from: "2026-03-01" })).toBe("1y");
    expect(read({ from: "2027-01-01", to: "2027-02-01" })).toBe("1y");
  });

  it("writes nothing for the default, a preset, or both days", () => {
    expect(periodToSearch("1y", "1y")).toEqual({
      period: undefined,
      from: undefined,
      to: undefined,
    });
    expect(periodToSearch("ytd", "1y")).toEqual({ period: "ytd", from: undefined, to: undefined });
    expect(periodToSearch({ first: "2026-01-01", last: "2026-06-30" }, "1y")).toEqual({
      period: undefined,
      from: "2026-01-01",
      to: "2026-06-30",
    });
  });
});

// Intl sets thin and no-break spaces; compare them as plain ones
const label = (from: string, to: string, locale: string) =>
  formatDateRange({ from, to }, locale).replaceAll(/\s/g, " ");

describe("labels", () => {
  it("write a range with its shared parts once, in the reader's language", () => {
    expect(label("2026-01-01", "2026-07-01", "en")).toBe("1 Jan – 30 Jun 2026");
    expect(label("2025-12-12", "2026-07-01", "en")).toBe("12 Dec 2025 – 30 Jun 2026");
    expect(label("2026-12-03", "2026-12-04", "en")).toBe("3 Dec 2026");
    expect(label("2026-01-01", "2026-07-01", "ru")).toMatch(/^1 янв\. – 30 июн\. 2026/);
  });
});

describe("stepping", () => {
  const options = { today: TODAY, first: "2024-03-10" };

  it("moves a span that opens with a month by its months, the last one whole", () => {
    const ytd = resolvePeriod("ytd", day);
    expect(stepRange(ytd, -1, options)).toEqual({ first: "2025-01-01", last: "2025-12-31" });
    expect(stepRange({ from: "2026-11-01", to: "2026-12-01" }, -1, options)).toEqual({
      first: "2026-10-01",
      last: "2026-10-31",
    });
  });

  it("cuts the span after at today, so last year steps on to the year to date", () => {
    expect(stepRange({ from: "2025-01-01", to: "2026-01-01" }, 1, options)).toEqual({
      first: "2026-01-01",
      last: TODAY,
    });
  });

  it("moves a span between the same day of two months by those months", () => {
    expect(stepRange(resolvePeriod("3m", day), -1, options)).toEqual({
      first: "2026-06-03",
      last: "2026-09-02",
    });
  });

  it("moves any other span by its days", () => {
    expect(stepRange({ from: "2026-11-10", to: "2026-11-17" }, -1, options)).toEqual({
      first: "2026-11-03",
      last: "2026-11-09",
    });
    expect(stepRange({ from: "2026-11-10", to: "2026-11-17" }, 1, options)).toEqual({
      first: "2026-11-17",
      last: "2026-11-23",
    });
  });

  it("follows the user's month start day", () => {
    expect(
      stepRange({ from: "2026-10-25", to: "2026-11-25" }, -1, { ...options, startDay: 25 }),
    ).toEqual({ first: "2026-09-25", last: "2026-10-24" });
  });

  it("has nothing after a span that reaches today, or before the first day with data", () => {
    expect(stepRange(resolvePeriod("ytd", day), 1, options)).toBeNull();
    expect(stepRange(resolvePeriod("1m", day), 1, options)).toBeNull();
    expect(stepRange({ from: "2024-03-10", to: "2026-12-03" }, -1, options)).toBeNull();
    expect(stepRange({ from: "2024-03-01", to: "2024-04-01" }, -1, options)).toBeNull();
  });

  it("names the preset a step lands on, and stays on all time", () => {
    const presets = ["ytd", "last-year", "all"] as const;
    const step = { ...options, presets, resolve: (p: Period) => resolvePeriod(p, options) };
    expect(stepPeriod("ytd", -1, step)).toBe("last-year");
    expect(stepPeriod("last-year", 1, step)).toBe("ytd");
    expect(stepPeriod("last-year", -1, step)).toEqual({ first: "2024-01-01", last: "2024-12-31" });
    expect(stepPeriod("all", -1, step)).toBeNull();
  });
});
