import { cn } from "cn";

// What a chart says on hover (DESIGN.md, Charts): the date, a headline amount when the total
// comes first, and the supporting figures. Rendered into the chart's own
// tooltip through `renderTooltipBody`, which places it and leaves its look to the body: the
// raised surface with the floating-layer shadow (DESIGN.md, Charts). The amounts are `Amount`s, so they follow the
// currency format and hide with the savings.
//
//   <ChartTooltip>
//     <ChartTooltipTitle>1 April 2026</ChartTooltipTitle>
//     <ChartTooltipSummary>
//       <ChartTooltipRow>
//         <ChartSwatch color="var(--savings)" />
//         <ChartTooltipLabel>Total</ChartTooltipLabel>
//         <Amount … size="label" />
//       </ChartTooltipRow>
//     </ChartTooltipSummary>
//     <ChartTooltipRow>…</ChartTooltipRow>
//     <ChartTooltipNote>Rates of 31 March 2026</ChartTooltipNote>
//   </ChartTooltip>

function ChartTooltip({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-tooltip"
      className={cn(
        "grid max-w-[min(22rem,calc(100vw-2rem))] min-w-52 grid-cols-[auto_1fr_auto] items-center gap-y-1.5 rounded-xl border border-border bg-surface-raised p-3 type-label text-foreground shadow-2xl glass:material glass:border-transparent",
        className,
      )}
      {...props}
    />
  );
}

function ChartTooltipTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-tooltip-title"
      className={cn("col-span-full mb-0.5 type-label font-semibold text-foreground", className)}
      {...props}
    />
  );
}

// The rows that lead, the total first, above what it is made of. The rule under them is there only
// when something follows.
function ChartTooltipSummary({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-tooltip-summary"
      className={cn(
        "col-span-full grid grid-cols-subgrid gap-y-1.5 not-last:mb-0.5 not-last:border-b not-last:border-border not-last:pb-2 [&>:first-child>[data-slot=chart-tooltip-label]]:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

// One series: a swatch, its name, and its value. `total` sets a closing line, what the rows above
// come to, apart with a rule above it. A row without a swatch leaves the swatch column empty, so
// the names stay aligned; the space after a swatch is the swatch's own, so a tooltip without any
// has no indent.
function ChartTooltipRow({
  total = false,
  className,
  ...props
}: React.ComponentProps<"div"> & { total?: boolean }) {
  return (
    <div
      data-slot="chart-tooltip-row"
      data-total={total || undefined}
      className={cn(
        "col-span-full grid grid-cols-subgrid items-center tabular-nums [&>:last-child]:justify-self-end [&>:last-child]:pl-4 [&>[data-slot=chart-swatch]]:mr-2 data-total:mt-0.5 data-total:border-t data-total:border-border data-total:pt-2",
        className,
      )}
      {...props}
    />
  );
}

function ChartTooltipLabel({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="chart-tooltip-label"
      className={cn(
        "col-start-2 min-w-0 text-pretty font-normal text-muted-foreground in-data-total:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

// A quiet line under the figures: the rates a converted value used.
function ChartTooltipNote({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-tooltip-note"
      className={cn("col-span-full mt-1 font-normal text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  ChartTooltip,
  ChartTooltipSummary,
  ChartTooltipTitle,
  ChartTooltipRow,
  ChartTooltipLabel,
  ChartTooltipNote,
};
