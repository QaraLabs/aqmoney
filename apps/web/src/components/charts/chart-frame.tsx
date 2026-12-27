import { cn } from "cn";

// The box a TanStack chart sits in. The chart draws its own SVG and tooltip (third-party DOM), so
// this sets what they inherit: label type for axis text in tabular numerals, so a column of
// right-aligned tick labels lines up by digit, and the surface colour behind focus dots
// and crosshair labels. The tooltip's look is `ChartTooltip`'s. `min-w-0` lets a chart shrink
// inside a grid or flex row instead of pushing the page wider.
//
//   <ChartFrame>
//     <Chart definition={definition} height={280} ariaLabel="…" renderTooltipBody={…} />
//   </ChartFrame>

function ChartFrame({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-frame"
      className={cn(
        "relative min-w-0 font-sans type-label text-faint tabular-nums",
        "[--ts-chart-crosshair-label-halo:var(--card)] [--ts-chart-crosshair-marker-fill:var(--card)] [--ts-chart-focus-fill:var(--card)]",
        className,
      )}
      {...props}
    />
  );
}

export { ChartFrame };
