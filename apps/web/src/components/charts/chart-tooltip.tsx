import { cn } from "cn";

// What a chart says on hover (DESIGN.md, Charts): the date, a headline amount when the total
// comes first, and the supporting figures. Rendered into the chart's own
// tooltip through `renderTooltipBody`, which places it and leaves its look to the body: the
// raised surface with the floating-layer shadow (DESIGN.md, Charts). The amounts are `Amount`s, so they follow the
// currency format and hide with the savings.
//
//   <ChartTooltip>
//     <ChartTooltipTitle>1 April 2026</ChartTooltipTitle>
//     <ChartTooltipRow>
//       <ChartSwatch color="var(--savings)" />
//       <ChartTooltipLabel>Kaspi Deposit</ChartTooltipLabel>
//       <Amount … size="label" />
//     </ChartTooltipRow>
//     <ChartTooltipRow total>…</ChartTooltipRow>
//     <ChartTooltipNote>Rates of 31 March 2026</ChartTooltipNote>
//   </ChartTooltip>

function ChartTooltip({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-tooltip"
      className={cn(
        "grid max-w-[min(22rem,calc(100vw-2rem))] min-w-52 grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1.5 rounded-xl border border-border bg-surface-raised p-3 type-label text-foreground shadow-2xl",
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

// A primary amount above the supporting rows. Allow the label to wrap before the number.
function ChartTooltipSummary({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      data-slot="chart-tooltip-summary"
      className="col-span-full mb-0.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-2 font-medium"
    >
      <span>{label}</span>
      {children}
    </div>
  );
}

// One series: a swatch, its name, and its value. `total` sets the closing line apart with a rule
// above it; a row without a swatch leaves the swatch column empty, so the names stay aligned.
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
        "col-span-full grid grid-cols-subgrid items-center [&>:last-child]:justify-self-end tabular-nums data-total:mt-0.5 data-total:border-t data-total:border-border data-total:pt-2",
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
