/** A few round figures for a chart's scale, all between the lowest and the highest. */
export function scaleTicks(highest: number, lowest = 0): Array<number> {
  const range = highest - lowest;
  if (range <= 0) {
    return [lowest];
  }
  const size = 10 ** Math.floor(Math.log10(range));
  const step = ([0.25, 0.5, 1, 2.5, 5].find((each) => range / (each * size) < 5) ?? 5) * size;
  const first = Math.ceil(lowest / step);
  const count = Math.floor(highest / step) - first;
  return Array.from({ length: count + 1 }, (_, index) => (first + index) * step);
}
