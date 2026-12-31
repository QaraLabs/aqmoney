/** How many years ahead a projection can look. */
export const SPANS = [1, 3, 5, 10] as const;
export type Span = (typeof SPANS)[number];
export const DEFAULT_SPAN: Span = 3;
