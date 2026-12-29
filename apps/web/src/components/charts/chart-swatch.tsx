import { cn } from "cn";

// A series' key in a tooltip row or a legend chip, drawn the way the series is: a line, a dashed
// line, or a filled block. The colour is the series' paint, a token (`var(--savings)`) or a
// category colour.

function ChartSwatch({
  color,
  shape = "line",
  className,
  style,
  ...props
}: React.ComponentProps<"span"> & { color?: string; shape?: "line" | "dashed" | "block" }) {
  return (
    <span
      data-slot="chart-swatch"
      data-shape={shape}
      aria-hidden
      className={cn(
        "inline-block h-0.5 w-3 shrink-0 rounded-full bg-(--swatch) data-[shape=block]:size-2.5 data-[shape=block]:rounded-[3px] data-[shape=dashed]:rounded-none data-[shape=dashed]:bg-transparent data-[shape=dashed]:bg-[linear-gradient(to_right,var(--swatch)_55%,transparent_55%)] data-[shape=dashed]:bg-size-[4.5px_2px]",
        className,
      )}
      style={{ ...style, "--swatch": color } as React.CSSProperties}
      {...props}
    />
  );
}

export { ChartSwatch };
