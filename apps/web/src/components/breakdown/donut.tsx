import { defineChart } from "@tanstack/charts";
import { pie, polar, radialArc } from "@tanstack/charts/polar";
import { Chart } from "@tanstack/charts/react";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { fromUnits } from "@aqmoney/core/lib/money.ts";

import { litBy } from "@aqmoney/core/lib/breakdown-items.ts";
import type {
  BreakdownItem,
  BreakdownSlice,
  FocusLink,
} from "@aqmoney/core/lib/breakdown-items.ts";

// The donut (DESIGN.md, Charts): categories on the inner ring; the outer ring only over a category
// that has subcategories, split into them in stepped tints of its colour inside its angle. A
// category with nothing to split has no outer arc. Hovering a category lights it and its
// subcategories, hovering a subcategory lights it and its category; the rest dims. The readout
// is beside the ring, or on a phone in it, drawn by the block. Lines that net to zero or below (a month of refunds) have
// no angle to draw and are left out of the ring; they stay in the list.

const dimUnlit = [
  {
    when: (ctx: {
      datum: BreakdownSlice;
      focus: { group: ReadonlyArray<{ datum: BreakdownSlice }> };
    }) => !ctx.focus.group.some((p) => litBy(p.datum, ctx.datum)),
    style: { opacity: 0.3 },
  },
];

export function Donut({
  items,
  label,
  single = false,
  onActiveChange,
  onLink,
}: {
  items: ReadonlyArray<BreakdownItem>;
  label: string;
  /** The categories alone as one thin ring, with room for the readout in it. */
  single?: boolean;
  onActiveChange: (key: string | null) => void;
  onLink: (focus: FocusLink) => void;
}) {
  const definition = useMemo(() => {
    const amount = (s: BreakdownSlice) => fromUnits(s.total.units);
    const inner = pie(
      items.filter((i) => i.total.units > 0).map((i) => ({ ...i, amount: amount(i) })),
      { value: "amount" },
    );
    // A subcategory that nets to zero or below has no angle; its parent's span then still holds
    // the rest, since a pie spreads what is positive over the whole span.
    const outer = (single ? [] : inner).flatMap((slice) =>
      pie(
        slice.children.filter((c) => c.total.units > 0).map((c) => ({ ...c, amount: amount(c) })),
        { value: "amount", startAngle: slice.startAngle, endAngle: slice.endAngle },
      ),
    );
    return defineChart({
      marks: [
        polar({
          scales: { angle: null, radius: null },
          marks: [
            radialArc(inner, {
              id: "groups",
              key: "key",
              innerRadius: ({ radius }) => radius * (single ? 0.82 : 0.66),
              outerRadius: ({ radius }) => radius * (single ? 1 : 0.88),
              padAngle: () => 0.012,
              cornerRadius: 3,
              fill: (s) => s.color,
              states: dimUnlit,
            }),
            radialArc(outer, {
              id: "subcategories",
              key: "key",
              innerRadius: ({ radius }) => radius * 0.91,
              outerRadius: ({ radius }) => radius,
              padAngle: () => 0.012,
              cornerRadius: 2,
              fill: (s) => s.color,
              states: dimUnlit,
            }),
          ],
        }),
      ],
      scales: { x: null, y: null },
      guides: false,
      margin: 0,
      focusRing: false,
    });
  }, [items, single]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        // as wide as the block gives it, and as tall as wide
        aspectRatio={1}
        ariaLabel={label}
        onRender={({ scene, interaction }) => {
          onLink((key) =>
            interaction.setControlledFocus(
              key === null ? null : (scene.points.find((p) => p.datum.key === key) ?? null),
              { source: "programmatic" },
            ),
          );
        }}
        onFocusChange={(point) => onActiveChange(point?.datum.key ?? null)}
      />
    </ChartFrame>
  );
}
