// The landing page's money over days, drawn as the app draws it (DESIGN.md, Landing): a straight line
// from each day to the next, never smoothed. A picture is WIDTH across and is stretched to the window.

export const WIDTH = 1440;

const x = (day: number, days: number) => Number(((day / (days - 1)) * WIDTH).toFixed(1));

/** The area between two lines of a height a day each, as a path. */
export function band(top: ReadonlyArray<number>, bottom: ReadonlyArray<number>): string {
  const there = top.map((y, day) => `${x(day, top.length)} ${y.toFixed(1)}`);
  const back = bottom.map((y, day) => `${x(day, top.length)} ${y.toFixed(1)}`).reverse();
  return `M${[...there, ...back].join("L")}Z`;
}

/** The area under one line, down to `floor`, without the days on which nothing changed. */
export function silhouette(heights: ReadonlyArray<number>, floor: number): string {
  const points = heights.flatMap((height, day) =>
    height === heights[day - 1] && height === heights[day + 1]
      ? []
      : [`${x(day, heights.length)} ${(floor - height).toFixed(1)}`],
  );
  return `M0 ${floor}L${points.join("L")}L${WIDTH} ${floor}Z`;
}
