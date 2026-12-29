import { cn } from "cn";

import { Skeleton } from "#/components/ui/skeleton.tsx";

// What a page shows while its data is read (DESIGN.md, Empty, loading, error): the shapes of what is
// coming, at its own sizes, so nothing moves when it arrives. Names differ in length as real ones do.

const NAMES = ["w-32", "w-24", "w-40", "w-28", "w-36", "w-20"];

/** Rows of a list: a chip, a name with an optional line under it, and an amount. */
export function RowsSkeleton({
  count,
  compact = false,
  described = false,
  amounts = true,
}: {
  count: number;
  /** The 40px row of ranked lists. */
  compact?: boolean;
  described?: boolean;
  amounts?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col">
      {Array.from({ length: count }, (_, row) => (
        <div
          key={row}
          className={cn("flex items-center", compact ? "h-row-compact gap-3" : "h-row gap-4")}
        >
          <Skeleton
            className={cn("shrink-0 rounded-full", compact ? "size-chip-sm" : "size-chip")}
          />
          <div className="mr-auto flex min-w-0 flex-col gap-2">
            <Skeleton className={cn("h-4 max-w-full", NAMES[row % NAMES.length])} />
            {described && <Skeleton className="h-3 w-24" />}
          </div>
          {amounts && <Skeleton className="h-4 w-20 shrink-0" />}
        </div>
      ))}
    </div>
  );
}

/** A breakdown: the ring beside its ranked list. */
export function RingSkeleton({ rows }: { rows: number }) {
  return (
    <div className="@container">
      <div className="grid items-center gap-x-12 gap-y-8 @[38rem]:grid-cols-2">
        <div className="size-56 animate-pulse rounded-full border-[28px] border-foreground/10 max-sm:size-40" />
        <RowsSkeleton count={rows} compact />
      </div>
    </div>
  );
}

const BARS = ["h-1/2", "h-2/3", "h-3/5", "h-3/4", "h-1/2", "h-4/5", "h-2/3", "h-full"];

/** A chart over time, as bars; `className` gives its height. */
export function BarsSkeleton({ className }: { className: string }) {
  return (
    <div className={cn("flex items-end gap-3", className)}>
      {BARS.map((height, bar) => (
        <Skeleton key={bar} className={cn("flex-1 rounded-md", height)} />
      ))}
    </div>
  );
}
