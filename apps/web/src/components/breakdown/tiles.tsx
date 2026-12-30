import { defineChart } from "@tanstack/charts";
import { treemap } from "@tanstack/charts/hierarchy/treemap";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { createAtom } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";
import { fromUnits } from "@aqmoney/core/lib/money.ts";

import { BREAKDOWN_HEIGHT, litBy } from "@aqmoney/core/lib/breakdown-items.ts";
import type {
  BreakdownItem,
  BreakdownSlice,
  FocusLink,
} from "@aqmoney/core/lib/breakdown-items.ts";
import { SliceTooltip } from "./slice-tooltip.tsx";

// Tiles (DESIGN.md, Charts): a treemap where a tile's area is its amount, in the line's colour at a
// low tint with the name on it when it fits. A category with subcategories is split into them
// inside its own tile, in the tints the donut's outer ring uses, and its tile stays as a faint frame
// round them, so they read as its parts. Hover lifts the tile and its category and dims the rest.

interface TileRow {
  readonly id: string;
  readonly parent: string | null;
  readonly amount: number;
  readonly slice: BreakdownSlice | null;
}

/** How far a split category's subcategories sit inside its tile, and every tile from the edge. */
const SUB_INSET = 6;

const sliceOfNode = (node: { data: TileRow | null }) => node.data?.slice ?? null;

export function Tiles({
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
  // The split category the list points at, which has no tile of its own to focus: its
  // subcategories then light together. Read by the focus states as they paint, and set before the
  // focus that repaints them.
  const [wholeGroup] = useState(() => createAtom<string | null>(null));
  const definition = useMemo(() => {
    const lit = (
      focused: { datum: { data: TileRow | null } },
      node: { data: TileRow | null },
    ): boolean => {
      const slice = sliceOfNode(node);
      const f = sliceOfNode(focused.datum);
      if (slice === null || f === null) {
        return false;
      }
      return wholeGroup.get() === null ? litBy(f, slice) : slice.group === wholeGroup.get();
    };
    const root = "\u0000root";
    const rows: Array<TileRow> = [{ id: root, parent: null, amount: 0, slice: null }];
    // the categories alone, each as large as all it holds: tiled with the same paddings, they land
    // exactly where the split categories' inner nodes do, so they frame their subcategories
    const frames: Array<TileRow> = [{ id: root, parent: null, amount: 0, slice: null }];
    const split = new Set<string>();
    for (const item of items) {
      if (item.total.units <= 0) {
        continue;
      }
      const children = item.children.filter((c) => c.total.units > 0);
      if (children.length > 0) {
        split.add(item.key);
      }
      // a category that is split is an inner node: its subcategories are the tiles
      rows.push({
        id: item.key,
        parent: root,
        amount: children.length > 0 ? 0 : fromUnits(item.total.units),
        slice: item,
      });
      for (const c of children) {
        rows.push({ id: c.key, parent: item.key, amount: fromUnits(c.total.units), slice: c });
      }
      frames.push({
        id: item.key,
        parent: root,
        amount:
          children.length > 0
            ? children.reduce((sum, c) => sum + fromUnits(c.total.units), 0)
            : fromUnits(item.total.units),
        slice: item,
      });
    }
    const layout = { nodeId: "id", parentId: "parent", value: "amount", paddingInner: 2 } as const;
    return defineChart({
      marks: [
        // a split category's own tile, faint in its colour, its subcategories inset inside it
        decorative(
          treemap(frames, {
            ...layout,
            paddingOuter: SUB_INSET,
            radius: 12,
            inset: 0,
            fill: (node) => {
              const slice = sliceOfNode(node);
              return slice && split.has(slice.key) ? slice.color : "none";
            },
            fillOpacity: 0.14,
          }),
        ),
        treemap(rows, {
          ...layout,
          paddingOuter: SUB_INSET,
          radius: 8,
          inset: 0,
          fill: (node) => sliceOfNode(node)?.color ?? "var(--chart-4)",
          fillOpacity: 0.42,
          label: (node) => sliceOfNode(node)?.label,
          labelFill: "var(--on-surface)",
          labelFontSize: 13,
          labelPadding: 10,
          states: [
            {
              when: (ctx) => !lit(ctx.focus.primary, ctx.datum),
              style: { opacity: 0.45 },
            },
            {
              when: (ctx) => lit(ctx.focus.primary, ctx.datum),
              style: { fillOpacity: 0.8 },
            },
          ],
        }),
      ],
      scales: { x: null, y: null },
      guides: false,
      margin: 0,
      focusRing: false,
      tooltip: { use: tooltip, portal, anchor: "pointer", placement: ["right", "left", "top"] },
    });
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
            const exact = scene.points.find((p) => sliceOfNode(p.datum)?.key === key);
            const sub = scene.points.find((p) => sliceOfNode(p.datum)?.group === key);
            wholeGroup.set(exact === undefined && sub !== undefined ? key : null);
            interaction.setControlledFocus(key === null ? null : (exact ?? sub ?? null), {
              source: "programmatic",
            });
          });
        }}
        onFocusChange={(point) =>
          onActiveChange(point ? (sliceOfNode(point.datum)?.key ?? null) : null)
        }
        renderTooltipBody={({ points }) => {
          // a split category the list points at reads as itself, not as its first subcategory
          const whole = items.find((i) => i.key === wholeGroup.get());
          const slice = whole ?? (points[0] ? sliceOfNode(points[0].datum) : null);
          return slice ? <SliceTooltip slice={slice} currency={currency} tone={tone} /> : null;
        }}
      />
    </ChartFrame>
  );
}
