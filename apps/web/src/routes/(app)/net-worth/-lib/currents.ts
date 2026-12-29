import { fromUnits } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";

import type { Lane, LaneMove } from "./wealth.ts";

// The geometry of the flow chart (DESIGN.md, Net worth): each account a lane as thick as its balance, stacked
// over a baseline with what is owed under it, and each transfer a ribbon as thick as its amount from the lane
// it left to the lane it reached. All in pixels.

/** Where the small lanes are gathered: Other accounts. */
export const OTHER = "\u0000other";
/** The same for what is owed. */
export const OTHER_OWED = "\u0000owed";

const isOwed = (lane: Lane) => lane.values.reduce((sum, v: Money) => sum + v.units, 0) < 0;
const largest = (lane: Lane) => Math.max(...lane.values.map((v) => Math.abs(v.units)));

/** One lane left over keeps its name: "Other" would say less in the same room. */
const first = (part: ReadonlyArray<Lane>, count: number) =>
  part.length === count + 1 ? part : part.slice(0, count);

/** Which lanes stand on their own: the `most` that held most, and two that are owed. The rest go together. */
export function ownLanes(lanes: ReadonlyArray<Lane>, most: number): (key: string) => string {
  const ranked = [...lanes].sort((a, b) => largest(b) - largest(a));
  const owed = ranked.filter(isOwed);
  const held = ranked.filter((lane) => !isOwed(lane));
  const kept = new Set([...first(held, most), ...first(owed, 2)].map((lane) => lane.key));
  const under = new Set(owed.map((lane) => lane.key));
  return (key) => (kept.has(key) ? key : under.has(key) ? OTHER_OWED : OTHER);
}

export interface LaneShape {
  readonly key: string;
  readonly owed: boolean;
  /** Its top and bottom at the opening evening and after each span. */
  readonly edges: ReadonlyArray<{ readonly top: number; readonly bottom: number }>;
}

export interface Ribbon {
  readonly key: string;
  readonly move: LaneMove;
  readonly thickness: number;
  /** The middle of its ends. */
  readonly from: number;
  readonly to: number;
}

export interface Currents {
  readonly shapes: ReadonlyArray<LaneShape>;
  readonly ribbons: ReadonlyArray<Ribbon>;
}

export function currents({
  lanes,
  moves,
  height,
  gap,
}: {
  /** From the top down, what is owed last. */
  lanes: ReadonlyArray<Lane>;
  moves: ReadonlyArray<LaneMove>;
  height: number;
  gap: number;
}): Currents {
  const evenings = lanes[0]?.values.length ?? 0;
  const held = lanes.filter((lane) => !isOwed(lane));
  const owed = lanes.filter(isOwed);
  const sizeOf = (lane: Lane, i: number) => {
    const value = fromUnits(lane.values[i]?.units ?? 0);
    // a card overdrawn for a while has nothing to show over the baseline
    return Math.max(isOwed(lane) ? -value : value, 0);
  };
  const most = (part: ReadonlyArray<Lane>) =>
    Math.max(
      ...Array.from({ length: evenings }, (_, i) =>
        part.reduce((sum, lane) => sum + sizeOf(lane, i), 0),
      ),
      0,
    );
  const scale =
    (height - Math.max(lanes.length - 1, 0) * gap) / Math.max(most(held) + most(owed), 1);
  const baseline = height - most(owed) * scale - owed.length * gap;

  const edges = new Map<string, Array<{ top: number; bottom: number }>>(
    lanes.map((lane) => [lane.key, []]),
  );
  for (let i = 0; i < evenings; i++) {
    let bottom = baseline;
    for (const lane of [...held].reverse()) {
      const top = bottom - sizeOf(lane, i) * scale;
      edges.get(lane.key)?.push({ top, bottom });
      bottom = top - gap;
    }
    let top = baseline + gap;
    for (const lane of owed) {
      const end = top + sizeOf(lane, i) * scale;
      edges.get(lane.key)?.push({ top, bottom: end });
      top = end + gap;
    }
  }
  const order = [...held, ...owed].map((lane) => lane.key);

  // ribbons on the same side of a lane stand beside each other instead of on top
  const used = new Map<string, number>();
  const take = (side: string, size: number) => {
    const before = used.get(side) ?? 0;
    used.set(side, before + size);
    return before;
  };
  const ribbons = [...moves]
    .sort((a, b) => b.value.units - a.value.units)
    .flatMap((move): Array<Ribbon> => {
      const thickness = fromUnits(move.value.units) * scale;
      const start = edges.get(move.from)?.[move.span];
      const end = edges.get(move.to)?.[move.span + 1];
      if (thickness < 1 || !start || !end) {
        return [];
      }
      const down = order.indexOf(move.to) > order.indexOf(move.from);
      const out = take(`${move.span}|${move.from}|out|${down}`, thickness);
      const into = take(`${move.span}|${move.to}|in|${down}`, thickness);
      const half = thickness / 2;
      const within = (y: number) => Math.min(Math.max(y, half), height - half);
      return [
        {
          key: `${move.span}|${move.from}|${move.to}`,
          move,
          thickness,
          from: within(down ? start.bottom - out - half : start.top + out + half),
          to: within(down ? end.top + into + half : end.bottom - into - half),
        },
      ];
    });
  return {
    shapes: lanes.map((lane) => ({
      key: lane.key,
      owed: isOwed(lane),
      edges: edges.get(lane.key) ?? [],
    })),
    ribbons,
  };
}

/** Label heights moved apart to at least `gap`, in order, none under `height`. */
export function spread(wanted: ReadonlyArray<number>, gap: number, height: number): Array<number> {
  const placed: Array<number> = [];
  for (const y of wanted) {
    placed.push(Math.max(y, (placed.at(-1) ?? -Infinity) + gap));
  }
  let limit = height;
  for (let i = placed.length - 1; i >= 0; i--) {
    placed[i] = Math.min(placed[i] ?? 0, limit);
    limit = (placed[i] ?? 0) - gap;
  }
  return placed;
}
