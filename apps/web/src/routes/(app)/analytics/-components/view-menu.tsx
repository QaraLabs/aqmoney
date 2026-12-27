import {
  CaretDownIcon,
  ChartBarIcon,
  ChartDonutIcon,
  CirclesThreeIcon,
  GridFourIcon,
  StorefrontIcon,
  TagIcon,
  type Icon,
} from "@phosphor-icons/react";

import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { includeCreditPayments } from "#/lib/device-preferences.ts";
import type { PeriodUnit } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

import { BREAKDOWN_CHARTS, BREAKDOWN_GROUPINGS } from "../-lib/view.ts";

// The trigger names the chart and grouping. Expenses also offer the shared repayment switch.

type Chart = (typeof BREAKDOWN_CHARTS)[number];
type Grouping = (typeof BREAKDOWN_GROUPINGS)[number];

const charts: Record<Chart, { icon: Icon; label: (inputs: { unit: PeriodUnit }) => string }> = {
  donut: { icon: ChartDonutIcon, label: m.analytics_chart_donut },
  trend: { icon: ChartBarIcon, label: m.analytics_chart_trend },
  tiles: { icon: GridFourIcon, label: m.analytics_chart_tiles },
  bubbles: { icon: CirclesThreeIcon, label: m.analytics_chart_bubbles },
};

const groupings: Record<Grouping, { icon: Icon; label: () => string }> = {
  category: { icon: TagIcon, label: m.analytics_by_category },
  payee: { icon: StorefrontIcon, label: m.analytics_by_payee },
};

export function ViewMenu({
  chart,
  by,
  unit,
  creditPayments,
  onChartChange,
  onGroupingChange,
  className,
}: {
  chart: Chart;
  by: Grouping;
  unit: PeriodUnit;
  creditPayments?: boolean;
  onChartChange: (chart: Chart) => void;
  onGroupingChange: (by: Grouping) => void;
  className?: string;
}) {
  const current = `${charts[chart].label({ unit })} · ${groupings[by].label()}`;
  const ChartIcon = charts[chart].icon;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" size="sm" className={className} />}
        aria-label={m.analytics_view_current({ view: current })}
      >
        <ChartIcon data-icon="inline-start" />
        {/* on a phone the card's title beside it says the grouping and the icon the chart; the
            menu's name still says both */}
        <span className="truncate max-sm:hidden">{current}</span>
        <CaretDownIcon data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        <DropdownMenuRadioGroup
          value={chart}
          onValueChange={(next: string) => {
            const picked = BREAKDOWN_CHARTS.find((c) => c === next);
            if (picked) onChartChange(picked);
          }}
        >
          <DropdownMenuLabel>{m.analytics_chart()}</DropdownMenuLabel>
          {BREAKDOWN_CHARTS.map((value) => {
            const { icon: ItemIcon, label } = charts[value];
            return (
              <DropdownMenuRadioItem key={value} value={value}>
                <ItemIcon />
                {label({ unit })}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={by}
          onValueChange={(next: string) => {
            const picked = BREAKDOWN_GROUPINGS.find((g) => g === next);
            if (picked) onGroupingChange(picked);
          }}
        >
          <DropdownMenuLabel>{m.analytics_by()}</DropdownMenuLabel>
          {BREAKDOWN_GROUPINGS.map((value) => {
            const { icon: ItemIcon, label } = groupings[value];
            return (
              <DropdownMenuRadioItem key={value} value={value}>
                <ItemIcon />
                {label()}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
        {creditPayments !== undefined && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              variant="box"
              checked={creditPayments}
              onCheckedChange={includeCreditPayments.set}
            >
              {m.overview_include_credit_payments()}
            </DropdownMenuCheckboxItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
