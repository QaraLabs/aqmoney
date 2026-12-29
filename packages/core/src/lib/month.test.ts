import { describe, expect, it } from "vite-plus/test";

import { currentMonth, isMonth, monthOf, monthRange, monthSchema, shiftMonth } from "./month.ts";

const month = (value: string) => monthSchema.parse(value);

describe("months", () => {
  it("shifts across years in both directions", () => {
    expect(shiftMonth(month("2026-12"), 1)).toBe("2027-01");
    expect(shiftMonth(month("2026-01"), -1)).toBe("2025-12");
    expect(shiftMonth(month("2026-05"), -17)).toBe("2024-12");
  });

  it("keeps months within the app's range", () => {
    expect(month("0001-01")).toBe("1900-01");
    expect(month("9999-12")).toBe("2199-12");
    expect(shiftMonth(month("1900-02"), -5)).toBe("1900-01");
    expect(shiftMonth(month("2199-11"), 3)).toBe("2199-12");
  });

  it("covers a month with an inclusive start and an exclusive end", () => {
    expect(monthRange(month("2026-12"))).toEqual({ from: "2026-12-01", to: "2027-01-01" });
    expect(monthRange(month("2026-02"))).toEqual({ from: "2026-02-01", to: "2026-03-01" });
  });

  it("reads the local calendar month", () => {
    expect(currentMonth(1, new Date(2026, 11, 31, 23, 59))).toBe("2026-12");
  });

  it("starts each month on the user's start day", () => {
    expect(monthRange(month("2026-12"), 25)).toEqual({ from: "2026-12-25", to: "2027-01-25" });
    // a start day past a month's length opens that month on its last day
    expect(monthRange(month("2026-01"), 31)).toEqual({ from: "2026-01-31", to: "2026-02-28" });
    expect(monthOf("2026-12-24", 25)).toBe("2026-11");
    expect(monthOf("2026-12-25", 25)).toBe("2026-12");
    expect(monthOf("2026-02-28", 31)).toBe("2026-02");
    expect(currentMonth(25, new Date(2027, 0, 3, 12))).toBe("2026-12");
  });

  it("accepts only real months", () => {
    expect(isMonth("2026-12")).toBe(true);
    expect(isMonth("2026-13")).toBe(false);
    expect(isMonth("2026-1")).toBe(false);
    expect(monthSchema.safeParse("2026-00").success).toBe(false);
  });
});
