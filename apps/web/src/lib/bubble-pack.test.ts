import { describe, expect, it } from "vite-plus/test";

import { encloseCircles, packBounds, packCircles } from "./bubble-pack.ts";

describe("bubble packing", () => {
  const radii = [10, 40, 25, 25, 5, 18];
  const circles = packCircles(radii, { gap: 2 });

  it("keeps the order of the radii given and puts the largest at the centre", () => {
    expect(circles.map((c) => c.r)).toEqual(radii);
    expect(circles[1]).toMatchObject({ x: 0, y: 0 });
  });

  it("never overlaps two circles", () => {
    for (const a of circles) {
      for (const b of circles) {
        if (a !== b) {
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.r + b.r + 2 - 1e-6);
        }
      }
    }
  });

  it("spreads wider than tall and is the same every time", () => {
    const box = packBounds(circles);
    expect(box.maxX - box.minX).toBeGreaterThan(box.maxY - box.minY);
    expect(packCircles(radii, { gap: 2 })).toEqual(circles);
  });

  it("encloses a group with room to spare around each circle", () => {
    const around = encloseCircles(circles, 3);
    for (const c of circles) {
      expect(Math.hypot(c.x - around.x, c.y - around.y) + c.r + 3).toBeLessThanOrEqual(
        around.r + 1e-6,
      );
    }
  });
});
