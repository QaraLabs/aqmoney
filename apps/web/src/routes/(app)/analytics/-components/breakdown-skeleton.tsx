import { BarsSkeleton, RingSkeleton, RowsSkeleton } from "#/components/skeletons.tsx";
import { Card, CardContent, CardHeader } from "#/components/ui/card.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** Breakdown's sections at their own heights, so loading moves nothing. */
export function BreakdownSkeleton() {
  return (
    <div className="flex flex-col gap-10 max-sm:gap-8" aria-busy aria-label={m.status_loading()}>
      <Card>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-8 w-48" />
          <BarsSkeleton className="h-24" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <Skeleton className="h-control w-full max-w-md" />
        </CardHeader>
        <CardContent>
          <RingSkeleton rows={8} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-24" />
        </CardHeader>
        <CardContent>
          <RowsSkeleton count={6} />
        </CardContent>
      </Card>
    </div>
  );
}
