import type { IconType } from "react-icons";
import {
  IoBarChart,
  IoColorFilter,
  IoGitNetwork,
  IoGrid,
  IoPieChart,
  IoPricetag,
  IoStorefront,
} from "react-icons/io5";
import { cn } from "cn";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import type { PeriodUnit } from "@aqmoney/core/lib/month.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { BREAKDOWN_GROUPINGS } from "../-lib/view.ts";
import type { BreakdownGrouping, BreakdownView } from "../-lib/view.ts";

// How the chart section is drawn and grouped (DESIGN.md, Breakdown): every choice in sight, one
// press each. The grouping is two icons, named in their tooltips, as a list and grid switch is.

const charts: Record<
  BreakdownView,
  { icon: IconType; label: (inputs: { unit: PeriodUnit }) => string }
> = {
  donut: { icon: IoPieChart, label: m.analytics_chart_donut },
  trend: { icon: IoBarChart, label: m.analytics_chart_trend },
  tiles: { icon: IoGrid, label: m.analytics_chart_tiles },
  bubbles: { icon: IoColorFilter, label: m.analytics_chart_bubbles },
  flow: { icon: IoGitNetwork, label: m.flow_title },
};

const groupings: Record<BreakdownGrouping, { icon: IconType; label: () => string }> = {
  category: { icon: IoPricetag, label: m.analytics_by_category },
  payee: { icon: IoStorefront, label: m.analytics_by_payee },
};

export function ChartTabs({
  charts: offered,
  value,
  unit,
  onValueChange,
}: {
  charts: ReadonlyArray<BreakdownView>;
  value: BreakdownView;
  unit: PeriodUnit;
  onValueChange: (chart: BreakdownView) => void;
}) {
  return (
    <SegmentedControl
      aria-label={m.analytics_chart()}
      values={offered}
      value={value}
      onValueChange={onValueChange}
      className="max-sm:w-full"
    >
      {offered.map((chart) => {
        const { icon: Icon, label } = charts[chart];
        return (
          <ToggleGroupItem key={chart} value={chart} aria-label={label({ unit })}>
            <Icon />
            {/* where they do not all fit, only the chosen one is named */}
            <span
              className={cn(
                chart === value ? "@max-xs/card-header:hidden" : "@max-2xl/card-header:hidden",
              )}
            >
              {label({ unit })}
            </span>
          </ToggleGroupItem>
        );
      })}
    </SegmentedControl>
  );
}

export function GroupingTabs({
  value,
  onValueChange,
}: {
  value: BreakdownGrouping;
  onValueChange: (by: BreakdownGrouping) => void;
}) {
  return (
    <SegmentedControl
      aria-label={m.analytics_by()}
      values={BREAKDOWN_GROUPINGS}
      value={value}
      onValueChange={onValueChange}
    >
      {BREAKDOWN_GROUPINGS.map((by) => {
        const { icon: Icon, label } = groupings[by];
        return (
          <Tooltip key={by}>
            <TooltipTrigger render={<ToggleGroupItem value={by} aria-label={label()} />}>
              <Icon />
            </TooltipTrigger>
            <TooltipContent>{label()}</TooltipContent>
          </Tooltip>
        );
      })}
    </SegmentedControl>
  );
}
