import { defineChart, dot, text } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleOrdinal } from "@tanstack/charts/scales/ordinal";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { createAtom } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { encloseCircles, packBounds, packCircles } from "#/lib/bubble-pack.ts";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";

import { BREAKDOWN_HEIGHT, litBy } from "@aqmoney/core/lib/breakdown-items.ts";
import type {
  BreakdownItem,
  BreakdownSlice,
  FocusLink,
} from "@aqmoney/core/lib/breakdown-items.ts";
import { SliceTooltip } from "./slice-tooltip.tsx";

// Bubbles (DESIGN.md, Charts): one circle per line, its area the amount, packed into a wide cluster
// (`packCircles`). A category with subcategories is a faint circle of its colour holding them, each
// a circle of its own in the tints the donut's outer ring uses, so every circle's area is still its
// amount. The packing is laid out in pixels of the chart's own size, so the definition is
// responsive and its scales map pixels one to one (no guides, no margin: the plot is the surface).
// A circle large enough carries its name. Hover lights the circle and its category and dims the
// rest, as Tiles does.

interface Bubble {
  readonly slice: BreakdownSlice;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

interface Line {
  readonly item: BreakdownItem;
  /** Its own circle, or the one around its subcategories. */
  readonly r: number;
  /** The circles drawn for it, centred on the line's: itself, or its subcategories. */
  readonly leaves: ReadonlyArray<Bubble>;
}

/** Radii are in units where the largest circle's is this, so the gaps below are proportions. */
const UNIT = 100;

export function Bubbles({
  items,
  label,
  currency,
  tone,
  onActiveChange,
  onLink,
}: {
  items: ReadonlyArray<BreakdownItem>;
  label: string;
  currency: CurrencyInfo;
  tone: "income" | "plain";
  onActiveChange: (key: string | null) => void;
  onLink: (focus: FocusLink) => void;
}) {
  // The split category the list points at, which has no circle of its own to focus: its
  // subcategories then light together. Read by the focus states as they paint, and set before the
  // focus that repaints them.
  const [wholeGroup] = useState(() => createAtom<string | null>(null));
  const definition = useMemo(() => {
    const lit = (focused: BreakdownSlice, slice: BreakdownSlice) =>
      wholeGroup.get() === null ? litBy(focused, slice) : slice.group === wholeGroup.get();
    const positive = items.filter((i) => i.total.units > 0);
    const largest = Math.max(
      1,
      ...positive.flatMap((i) => [i, ...i.children].map((s) => s.total.units)),
    );
    // area proportional to the amount
    const radius = (s: BreakdownSlice) => Math.sqrt(s.total.units / largest) * UNIT;
    const lines: Array<Line> = positive.map((item) => {
      const children = item.children.filter((c) => c.total.units > 0);
      if (children.length === 0) {
        return { item, r: radius(item), leaves: [{ slice: item, x: 0, y: 0, r: radius(item) }] };
      }
      // a round cluster, as it sits inside a circle
      const packed = packCircles(children.map(radius), { gap: 2, stretch: 1 });
      const around = encloseCircles(packed, 4);
      return {
        item,
        r: around.r,
        leaves: packed.flatMap((p) => {
          const slice = children[p.index];
          return slice ? [{ slice, x: p.x - around.x, y: p.y - around.y, r: p.r }] : [];
        }),
      };
    });
    const packed = packCircles(
      lines.map((l) => l.r),
      { gap: 4, stretch: 2.2 },
    );
    const box = packBounds(packed);
    // each slice once: an ordinal scale drops a repeated key, which would shift every colour after it
    const keys = [...new Set(lines.flatMap((l) => [l.item, ...l.leaves.map((b) => b.slice)]))];
    return defineChart(
      ({ width, height }) => {
        const scale = Math.min(
          (width - 8) / Math.max(1, box.maxX - box.minX),
          (height - 8) / Math.max(1, box.maxY - box.minY),
        );
        const cx = width / 2 - ((box.minX + box.maxX) / 2) * scale;
        const cy = height / 2 - ((box.minY + box.maxY) / 2) * scale;
        const groups: Array<Bubble> = [];
        const bubbles: Array<Bubble> = [];
        for (const c of packed) {
          const line = lines[c.index];
          if (!line) {
            continue;
          }
          const x = cx + c.x * scale;
          const y = cy + c.y * scale;
          if (line.leaves[0]?.slice !== line.item) {
            groups.push({ slice: line.item, x, y, r: line.r * scale });
          }
          for (const b of line.leaves) {
            bubbles.push({
              slice: b.slice,
              x: x + b.x * scale,
              y: y + b.y * scale,
              r: b.r * scale,
            });
          }
        }
        const named = bubbles.filter((b) => b.r >= 30);
        return {
          marks: [
            // the circle round a category's subcategories only groups them; they own the focus
            decorative(
              dot(groups, {
                x: "x",
                y: "y",
                r: "r",
                key: (b: Bubble) => b.slice.key,
                color: (b: Bubble) => b.slice.key,
                fillOpacity: 0.14,
              }),
            ),
            dot(bubbles, {
              x: "x",
              y: "y",
              r: "r",
              key: (b: Bubble) => b.slice.key,
              color: (b: Bubble) => b.slice.key,
              fillOpacity: 0.42,
              states: [
                {
                  when: (ctx) => !lit(ctx.focus.primary.datum.slice, ctx.datum.slice),
                  style: { opacity: 0.45 },
                },
                {
                  when: (ctx) => lit(ctx.focus.primary.datum.slice, ctx.datum.slice),
                  style: { fillOpacity: 0.8 },
                },
              ],
            }),
            decorative(
              text(named, {
                x: "x",
                y: "y",
                text: (b) => b.slice.label,
                fill: "var(--on-surface)",
                fontSize: 13,
                fontWeight: 500,
              }),
            ),
          ],
          scales: {
            x: { scale: scaleLinear().domain([0, width]) },
            y: { scale: scaleLinear().domain([height, 0]) },
          },
          // each line and subcategory keeps its own colour: an ordinal scale from its key to it
          color: {
            scale: scaleOrdinal<string, string>()
              .domain(keys.map((s) => s.key))
              .range(keys.map((s) => s.color)),
          },
          guides: false,
          margin: 0,
        };
      },
      {
        focusRing: false,
        tooltip: { use: tooltip, portal, anchor: "point", placement: ["right", "left", "top"] },
      },
    );
  }, [items, wholeGroup]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={BREAKDOWN_HEIGHT}
        initialWidth={560}
        ariaLabel={label}
        onRender={({ scene, interaction }) => {
          onLink((key) => {
            const exact = scene.points.find((p) => p.datum.slice.key === key);
            const sub = scene.points.find((p) => p.datum.slice.group === key);
            wholeGroup.set(exact === undefined && sub !== undefined ? key : null);
            interaction.setControlledFocus(key === null ? null : (exact ?? sub ?? null), {
              source: "programmatic",
            });
          });
        }}
        onFocusChange={(point) => onActiveChange(point?.datum.slice.key ?? null)}
        renderTooltipBody={({ points }) => {
          // a split category the list points at reads as itself, not as its first subcategory
          const whole = items.find((i) => i.key === wholeGroup.get());
          const slice = whole ?? points[0]?.datum.slice;
          return slice ? <SliceTooltip slice={slice} currency={currency} tone={tone} /> : null;
        }}
      />
    </ChartFrame>
  );
}
