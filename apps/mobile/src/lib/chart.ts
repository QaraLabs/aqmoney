/** Two or three round figures for a chart's scale, from 0 up to about the highest. */
export function scaleTicks(highest: number): Array<number> {
  if (highest <= 0) {
    return [0];
  }
  const size = 10 ** Math.floor(Math.log10(highest));
  const step = [0.25, 0.5, 1, 2.5, 5].find((each) => highest / (each * size) < 3.5) ?? 5;
  const count = Math.floor(highest / (step * size));
  return Array.from({ length: count + 1 }, (_, index) => index * step * size);
}

interface Course {
  readonly day: number;
  readonly spent: number;
  readonly income: number;
}

/** The stretches of the month where more was spent than earned, from where the two lines cross to where they meet. */
export function overspent(points: ReadonlyArray<Course>) {
  const runs: Array<Array<{ x: number; y: number }>> = [];
  let run: Array<{ x: number; y: number }> | null = null;
  points.forEach((point, index) => {
    const before = points[index - 1];
    const gap = point.spent - point.income;
    const gapBefore = before ? before.spent - before.income : gap;
    if (before && gap > 0 !== gapBefore > 0) {
      const share = gapBefore / (gapBefore - gap);
      const meeting = {
        x: before.day + share * (point.day - before.day),
        y: before.spent + share * (point.spent - before.spent),
      };
      if (run) {
        run.push(meeting);
        run = null;
      } else {
        run = [meeting];
        runs.push(run);
      }
    }
    if (gap > 0) {
      if (!run) {
        run = [];
        runs.push(run);
      }
      run.push({ x: point.day, y: point.spent });
    }
  });
  return runs;
}
