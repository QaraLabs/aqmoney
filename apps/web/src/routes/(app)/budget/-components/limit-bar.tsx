import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";

import { Progress } from "#/components/ui/progress.tsx";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The whole bar is the limit; past it, the whole bar is what was spent, the part over it in red.
export function LimitBar({
  share,
  over,
  pace,
  name,
  thin = false,
}: {
  share: number;
  over: boolean;
  pace: number | undefined;
  name: string;
  /** Under a name on a phone's page, where it stands for the line between two rows too. */
  thin?: boolean;
}) {
  const locale = useSelector(localeAtom);
  if (!over) {
    return (
      <Progress
        value={Math.min(share, 1) * 100}
        marker={share < 1 ? pace : undefined}
        markerLabel={m.plan_pace_today()}
        aria-label={m.plan_budget_progress({ name })}
        className={thin ? "h-2.75 content-center [&_[data-slot=progress-track]]:h-0.75" : undefined}
      />
    );
  }
  return (
    <div
      role="progressbar"
      aria-label={m.plan_budget_progress({ name })}
      aria-valuenow={100}
      aria-valuetext={formatPercent(share, locale)}
      className={cn("flex h-1.5 gap-0.5 overflow-hidden rounded-full", thin && "my-1 h-0.75")}
    >
      <span className="bg-primary" style={{ width: `${100 / share}%` }} />
      <span className="flex-1 bg-negative" />
    </div>
  );
}
