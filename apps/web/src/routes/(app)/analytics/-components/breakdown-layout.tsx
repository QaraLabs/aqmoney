import { cn } from "cn";

import { Card, CardContent, CardHeader } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { m } from "#/shared/i18n/messages.js";

/**
 * Breakdown's composition (DESIGN.md, Breakdown), shared with its skeleton so loading moves
 * nothing. Its own width decides, not the window's, as the accounts panel takes a share of it:
 *
 * - wide enough for the chart and its list side by side next to a column (64rem): the total and
 *   the months around it on top; the chart beside the largest transactions, one row of equal
 *   height that the chart's card sets; what changed under them, full width;
 * - narrower, from 56rem: the chart takes the full width, so it keeps its list beside it instead
 *   of stacking into a tall card, and what changed and the largest share the row under it;
 * - narrower still: one column, the total, where it went, why it differs from the month before,
 *   then the detail.
 *
 * The order of the cards is that last one everywhere; the wider layouts only place them.
 */
export function BreakdownLayout({
  summary,
  chart,
  changes,
  largest,
  ...props
}: {
  summary: React.ReactNode;
  chart: React.ReactNode;
  /** What changed; nothing while the period is compared with nothing. */
  changes: React.ReactNode;
  largest: React.ReactNode;
} & React.ComponentProps<"div">) {
  return (
    <div className="@container" {...props}>
      <div className="grid gap-x-12 gap-y-10 @[56rem]:grid-cols-2 @[64rem]:grid-cols-3">
        <Card className="@[56rem]:col-span-2 @[64rem]:col-span-3">{summary}</Card>
        <Card className="@[56rem]:col-span-2 @[64rem]:col-start-1 @[64rem]:row-start-2">
          {chart}
        </Card>
        {changes && (
          <div className="flex min-w-0 flex-col *:flex-1 @[64rem]:col-span-3 @[64rem]:row-start-3">
            {changes}
          </div>
        )}
        {/* stretched to its row, whose height the card beside it sets; alone in it, all of it */}
        <div
          className={cn(
            "flex min-w-0 flex-col *:flex-1 @[64rem]:col-span-1 @[64rem]:col-start-3 @[64rem]:row-start-2",
            changes ? "@[56rem]:col-span-1" : "@[56rem]:col-span-2 @[64rem]:col-span-1",
          )}
        >
          {largest}
        </div>
      </div>
    </div>
  );
}

export function BreakdownSkeleton() {
  return (
    <BreakdownLayout
      aria-busy
      aria-label={m.status_loading()}
      summary={
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      }
      chart={
        <>
          <CardHeader>
            <Skeleton className="h-6 w-40" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-96 w-full" />
          </CardContent>
        </>
      }
      changes={
        <Card>
          <CardContent>
            <Skeleton className="h-40 w-full" />
          </CardContent>
        </Card>
      }
      largest={
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-24" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-72 w-full" />
          </CardContent>
        </Card>
      }
    />
  );
}
