import { describe, expect, it } from "vite-plus/test";

import { money } from "./money.ts";
import { daysOfLiving } from "./runway.ts";

const kzt = (amount: number) => money(amount, 4);

describe("daysOfLiving", () => {
  it("counts the days money lasts", () => {
    expect(daysOfLiving(kzt(1200), kzt(100))).toBe(365);
    expect(daysOfLiving(kzt(-10), kzt(100))).toBe(0);
    expect(daysOfLiving(kzt(10), kzt(0))).toBe(0);
  });

  it("stops at a century, so its last day is still a date", () => {
    expect(daysOfLiving(kzt(5_000_000), kzt(1))).toBe(36_525);
  });
});
