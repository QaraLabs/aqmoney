import { describe, expect, it } from "vite-plus/test";

import { monthSchema } from "@aqmoney/core/lib/month.ts";

import { stripEnd } from "./view.ts";

const month = (value: string) => monthSchema.parse(value);

describe("stripEnd", () => {
  it("keeps the chosen period inside the strip and out of the future", () => {
    const now = month("2026-12");
    expect(stripEnd(month("2026-11"), now)).toBe("2026-12");
    expect(stripEnd(month("2024-02"), now, "quarter")).toBe("2025-07");
    expect(stripEnd(month("2020-08"), now, "year")).toBe("2023-01");
  });
});
