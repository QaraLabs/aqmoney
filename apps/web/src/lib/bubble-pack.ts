// Bubbles (DESIGN.md, Charts): circles sized by amount, packed into a cluster without overlap. The
// largest sits at the centre; each next one is placed against one already placed, at the free spot
// closest to the centre, measured with a stretched horizontal axis so the cluster spreads into a
// wide card instead of a ball. Deterministic: the same radii always give the same picture.

export interface PackedCircle {
  /** Index into the radii given. */
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

const STEPS = 48;

/**
 * Centres for circles of the given radii around (0, 0), `gap` apart at least. `stretch` weighs
 * vertical distance more than horizontal (2 makes the cluster about twice as wide as tall).
 */
export function packCircles(
  radii: ReadonlyArray<number>,
  { gap = 4, stretch = 2 }: { gap?: number; stretch?: number } = {},
): Array<PackedCircle> {
  const order = radii
    .map((r, index) => ({ r, index }))
    .sort((a, b) => b.r - a.r || a.index - b.index);
  const placed: Array<PackedCircle> = [];
  for (const { r, index } of order) {
    if (placed.length === 0) {
      placed.push({ index, x: 0, y: 0, r });
      continue;
    }
    let best: { x: number; y: number; score: number } | null = null;
    for (const other of placed) {
      for (let step = 0; step < STEPS; step++) {
        const angle = (step / STEPS) * Math.PI * 2;
        const x = other.x + Math.cos(angle) * (other.r + r + gap);
        const y = other.y + Math.sin(angle) * (other.r + r + gap);
        const free = placed.every((p) => Math.hypot(p.x - x, p.y - y) >= p.r + r + gap - 1e-6);
        if (!free) {
          continue;
        }
        const score = x * x + y * y * stretch * stretch;
        if (best === null || score < best.score) {
          best = { x, y, score };
        }
      }
    }
    // every placed circle has free room on its outer side, so a spot is always found
    placed.push({ index, x: best?.x ?? 0, y: best?.y ?? 0, r });
  }
  return placed.sort((a, b) => a.index - b.index);
}

/** The bounding box of packed circles. */
export function packBounds(circles: ReadonlyArray<PackedCircle>) {
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  for (const c of circles) {
    minX = Math.min(minX, c.x - c.r);
    maxX = Math.max(maxX, c.x + c.r);
    minY = Math.min(minY, c.y - c.r);
    maxY = Math.max(maxY, c.y + c.r);
  }
  return { minX, maxX, minY, maxY };
}

/**
 * A circle around packed circles, `pad` clear of each: centred on their bounding box, so a group
 * packed round its largest circle sits in the middle of it. Not the smallest such circle, but
 * close to it for a cluster packed with `stretch` 1.
 */
export function encloseCircles(circles: ReadonlyArray<PackedCircle>, pad = 0) {
  const box = packBounds(circles);
  const x = (box.minX + box.maxX) / 2;
  const y = (box.minY + box.maxY) / 2;
  const r = Math.max(0, ...circles.map((c) => Math.hypot(c.x - x, c.y - y) + c.r)) + pad;
  return { x, y, r };
}
