import { defineChart, lineY } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { useMemo } from "react";

import { fromUnits } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";

import { chartTheme } from "./chart-theme.ts";

// A trend in a row (DESIGN.md, Net worth 5): one 1.5px line with no axes, no grid and no hover,
// scaled to its own range so the shape reads at row height. It is decoration beside exact figures
// in the same row, so it is hidden from assistive technology and takes no focus.

function Sparkline({
  values,
  color,
  width = 112,
  height = 32,
  className,
}: {
  values: ReadonlyArray<Money>;
  color: string;
  /** `full`: as wide as its place, for a trend under a figure rather than in a row. */
  width?: number | "full";
  height?: number;
  className?: string;
}) {
  const definition = useMemo(
    () =>
      defineChart({
        marks: [
          lineY(
            values.map((value, index) => ({ index, value: fromUnits(value.units) })),
            { x: "index", y: "value", stroke: color, strokeWidth: 1.5 },
          ),
        ],
        scales: { x: { scale: scaleLinear }, y: { scale: scaleLinear } },
        guides: false,
        margin: 2,
        theme: chartTheme,
        keyboard: false,
        pointer: false,
        focusRing: false,
      }),
    [values, color],
  );
  return (
    <div aria-hidden className={className}>
      <Chart
        definition={definition}
        {...(width !== "full" && { width })}
        height={height}
        ariaLabel=""
        tabIndex={-1}
      />
    </div>
  );
}

export { Sparkline };
