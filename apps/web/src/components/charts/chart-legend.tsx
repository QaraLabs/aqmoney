import { EyeSlashIcon } from "@phosphor-icons/react";
import { cn } from "cn";

import { ScrollRow } from "#/components/scroll-row.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import { m } from "#/shared/i18n/messages.js";

import { ChartSwatch } from "./chart-swatch.tsx";

// A chart's legend (DESIGN.md, Charts): one chip per series that shows or hides it. A shown series
// is a pressed chip (`aria-pressed`) with its swatch in the series' colour. A series turned off
// keeps its chip so it can come back, and reads as off at a glance: no fill, the name muted and
// struck through, the swatch in faint ink and, for a block, hollow. A series whose account group
// is hidden (DESIGN.md, Hiding balances) is `concealed`: the chart leaves it out, and its chip shows
// an eye-slash and cannot be turned on until the group is shown again. The chart owns which series
// are shown. The chips stay on one line at every width and scroll sideways when they do not fit
// (ScrollRow), so however many series there are, the legend is one control tall and the plot under
// it never moves. The first chip sits on the content edge.
//
//   <ChartLegend aria-label="Series">
//     <ChartLegendItem color="var(--savings)" pressed={shown.value} onPressedChange={…}>
//       Savings value
//     </ChartLegendItem>
//   </ChartLegend>

function ChartLegend({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <ScrollRow
      wrap={false}
      data-slot="chart-legend"
      role="group"
      className={cn("gap-2 [--bleed:--spacing(2)]! px-0!", className)}
      {...props}
    />
  );
}

function ChartLegendItem({
  color,
  shape,
  concealed = false,
  pressed,
  disabled,
  children,
  ...props
}: React.ComponentProps<typeof Toggle> & {
  color: string;
  shape?: React.ComponentProps<typeof ChartSwatch>["shape"];
  /** The series' group is hidden: left out of the chart, and not to be turned on from here. */
  concealed?: boolean;
}) {
  return (
    <Toggle
      variant="legend"
      size="text"
      data-slot="chart-legend-item"
      data-concealed={concealed || undefined}
      pressed={concealed ? false : pressed}
      disabled={concealed || disabled}
      {...props}
    >
      {/* one slot for the swatch or the eye, so hiding a group does not change the chip's width */}
      <span className="flex w-3.5 shrink-0 justify-center">
        {concealed ? (
          <EyeSlashIcon className="size-3.5" />
        ) : (
          <ChartSwatch
            color={pressed ? color : "var(--on-surface-faint)"}
            shape={shape}
            className="group-aria-[pressed=false]/toggle:data-[shape=block]:bg-transparent group-aria-[pressed=false]/toggle:data-[shape=block]:ring-[1.5px] group-aria-[pressed=false]/toggle:data-[shape=block]:ring-(--swatch) group-aria-[pressed=false]/toggle:data-[shape=block]:ring-inset"
          />
        )}
      </span>
      <span className={cn(!concealed && "group-aria-[pressed=false]/toggle:line-through")}>
        {children}
      </span>
      {concealed && <span className="sr-only">{m.chart_series_hidden()}</span>}
    </Toggle>
  );
}

export { ChartLegend, ChartLegendItem };
