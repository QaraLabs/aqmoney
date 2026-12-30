import { describe, expect, it } from "vite-plus/test";

import { monthSchema } from "@aqmoney/core/lib/month.ts";

import { monthWeeks } from "./calendar.ts";

describe("monthWeeks", () => {
  it("puts a month's days under their weekdays, Monday first", () => {
    const weeks = monthWeeks(monthSchema.parse("2026-12"));
    // 1 December 2026 is a Tuesday, the 31st a Thursday
    expect(weeks).toHaveLength(5);
    expect(weeks[0]?.slice(0, 2)).toEqual([null, "2026-12-01"]);
    expect(weeks[4]).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      null,
      null,
      null,
    ]);
  });

  it("needs no empty week for a February that starts on a Monday", () => {
    const weeks = monthWeeks(monthSchema.parse("2027-02"));
    expect(weeks).toHaveLength(4);
    expect(weeks[0]?.[0]).toBe("2027-02-01");
    expect(weeks[3]?.[6]).toBe("2027-02-28");
  });
});
