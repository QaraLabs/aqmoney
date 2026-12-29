/** How many years ahead a projection can look. */
export const SPANS = [1, 3, 5, 10] as const;
export type Span = (typeof SPANS)[number];
export const DEFAULT_SPAN: Span = 3;

/** Two years or more, and a whole one, are said in years; "18 months" is easier than "1 year 6 months". */
export const yearsAndMonths = (months: number): { years: number; months: number } =>
  months === 12 || months >= 24
    ? { years: Math.floor(months / 12), months: months % 12 }
    : { years: 0, months };

/** The step an amount of this size is tried in: 1, 2 or 5 of some power of ten, about a hundredth of it. */
export function niceStep(size: number): number {
  const rough = Math.max(Math.abs(size) / 100, 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 5].find((n) => n * power >= rough) ?? 10) * power;
}
