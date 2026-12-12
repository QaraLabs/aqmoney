import { describe, expect, it } from "vite-plus/test";

import { comparison, firstDays, sameDays } from "./compare.ts";
import { monthSchema } from "./month.ts";

const month = (value: string) => monthSchema.parse(value);
const MAR = month("2026-03");
const finished = { today: "2026-05-10", startDay: 1, first: undefined };

describe("comparison", () => {
  it("compares a finished month with whole months", () => {
    expect(comparison(MAR, "previous", finished).ranges).toEqual([
      { from: "2026-02-01", to: "2026-03-01" },
    ]);
    expect(comparison(MAR, "year", finished).ranges).toEqual([
      { from: "2025-03-01", to: "2025-04-01" },
    ]);
    expect(comparison(MAR, "typical", finished).months).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(comparison(MAR, "previous", finished).days).toBeUndefined();
  });

  it("cuts each base month to the days gone by while the month runs", () => {
    const running = comparison(MAR, "typical", { ...finished, today: "2026-03-10" });
    expect(running.days).toBe(10);
    expect(running.ranges).toEqual([
      { from: "2025-12-01", to: "2025-12-11" },
      { from: "2026-01-01", to: "2026-01-11" },
      { from: "2026-02-01", to: "2026-02-11" },
    ]);
    // past a shorter month's end, the whole of it
    expect(comparison(MAR, "previous", { ...finished, today: "2026-03-30" }).ranges).toEqual([
      { from: "2026-02-01", to: "2026-03-01" },
    ]);
  });

  it("counts days from the user's month start", () => {
    // with the 25th, 2026-03 runs 25 Mar – 24 Apr; on 29 Mar five days have gone by
    const running = comparison(MAR, "previous", { ...finished, today: "2026-03-29", startDay: 25 });
    expect(running.days).toBe(5);
    expect(running.ranges).toEqual([{ from: "2026-02-25", to: "2026-03-02" }]);
  });

  it("leaves out months before the ledger's first", () => {
    const first = month("2026-01");
    expect(comparison(MAR, "typical", { ...finished, first }).months).toEqual([
      "2026-01",
      "2026-02",
    ]);
    expect(comparison(MAR, "year", { ...finished, first }).ranges).toEqual([]);
  });
});

describe("same days", () => {
  it("cuts a month to its first days, or keeps a shorter one whole", () => {
    const FEB = month("2026-02");
    expect(firstDays(FEB, 5, 1)).toEqual({ from: "2026-02-01", to: "2026-02-06" });
    expect(firstDays(FEB, 30, 1)).toEqual({ from: "2026-02-01", to: "2026-03-01" });
    expect(firstDays(FEB, 9, 25)).toEqual({ from: "2026-02-25", to: "2026-03-06" });
  });

  it("cuts the months before a running one and keeps it whole", () => {
    const on = (id: string, date: string) => ({ id, date });
    const kept = sameDays(
      [
        on("a", "2026-01-03"),
        on("b", "2026-01-20"),
        on("c", "2026-02-05"),
        on("d", "2026-02-06"),
        on("e", "2026-03-02"),
        on("f", "2026-03-28"),
      ],
      MAR,
      5,
      1,
    );
    expect(kept.map((t) => t.id)).toEqual(["a", "c", "e", "f"]);
  });

  it("counts each earlier month from the user's month start", () => {
    // with the 25th, 2026-02 runs 25 Feb – 24 Mar; on 28 Feb, 2026-01 reads 25–28 Jan
    const kept = sameDays(
      [
        { id: "a", date: "2026-01-28" },
        { id: "b", date: "2026-01-29" },
        { id: "c", date: "2026-02-26" },
      ],
      month("2026-02"),
      4,
      25,
    );
    expect(kept.map((t) => t.id)).toEqual(["a", "c"]);
  });
});

describe("quarter and year", () => {
  it("compares a running quarter with the same days of the ones before", () => {
    const running = comparison(MAR, "typical", {
      today: "2026-01-10",
      startDay: 1,
      first: month("2025-05"),
      unit: "quarter",
    });
    // Q2 2025 holds the ledger's first month, so all three quarters before Q1 2026 count
    expect(running.months).toEqual(["2025-04", "2025-07", "2025-10"]);
    expect(running.days).toBe(10);
    expect(running.ranges[0]).toEqual({ from: "2025-04-01", to: "2025-04-11" });
  });

  it("takes whole years from the user's month start", () => {
    expect(
      comparison(MAR, "previous", { ...finished, today: "2027-05-10", startDay: 25, unit: "year" })
        .ranges,
    ).toEqual([{ from: "2025-01-25", to: "2026-01-25" }]);
  });
});
