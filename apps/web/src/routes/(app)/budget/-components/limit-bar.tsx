import { useSelector } from "@tanstack/react-store";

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
}: {
  share: number;
  over: boolean;
  pace: number | undefined;
  name: string;
}) {
  const locale = useSelector(localeAtom);
  if (!over) {
    return (
      <Progress
        value={Math.min(share, 1) * 100}
        marker={share < 1 ? pace : undefined}
        markerLabel={m.plan_pace_today()}
        aria-label={m.plan_budget_progress({ name })}
      />
    );
  }
  return (
    <div
      role="progressbar"
      aria-label={m.plan_budget_progress({ name })}
      aria-valuenow={100}
      aria-valuetext={formatPercent(share, locale)}
      className="flex h-1.5 gap-0.5 overflow-hidden rounded-full"
    >
      <span className="bg-primary" style={{ width: `${100 / share}%` }} />
      <span className="flex-1 bg-negative" />
    </div>
  );
}
