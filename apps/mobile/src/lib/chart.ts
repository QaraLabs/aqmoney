/** A few round figures for a chart's scale, all between the lowest and the highest. */
export function scaleTicks(highest: number, lowest = 0): Array<number> {
  const range = highest - lowest;
  if (range <= 0) {
    return [lowest];
  }
  const size = 10 ** Math.floor(Math.log10(range));
  const step = ([0.25, 0.5, 1, 2.5, 5].find((each) => range / (each * size) < 3.5) ?? 5) * size;
  const first = Math.ceil(lowest / step);
  const count = Math.floor(highest / step) - first;
  return Array.from({ length: count + 1 }, (_, index) => (first + index) * step);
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
