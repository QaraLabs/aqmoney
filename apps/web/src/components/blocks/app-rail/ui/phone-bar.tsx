import { Link, useMatchRoute } from "@tanstack/react-router";
import { flushSync } from "react-dom";
import type { IconType } from "react-icons";
import {
  IoAdd,
  IoHome,
  IoHomeOutline,
  IoPieChart,
  IoPieChartOutline,
  IoSpeedometer,
  IoSpeedometerOutline,
} from "react-icons/io5";

import { Button } from "#/components/ui/button.tsx";
import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The bar along the bottom of a phone (DESIGN.md, Phones): the three screens it is opened for, and New
// transaction at its end, under the thumb. The other screens are at the end of Breakdown,
// and light none of them.
export function PhoneBar({ onNewTransaction }: { onNewTransaction: () => void }) {
  const at = useMatchRoute();
  const { month, compare } = useScreenSearch().month;
  return (
    <div className="order-last flex shrink-0 items-center border-t border-outline bg-surface-raised px-1 pb-[env(safe-area-inset-bottom)]">
      <nav aria-label={m.rail_label()} className="flex min-w-0 flex-3">
        <BarItem
          icon={IoHomeOutline}
          activeIcon={IoHome}
          label={m.tab_home()}
          active={Boolean(at({ to: "/transactions" }))}
          // the whole of it again from an account's page, which is the same route
          render={<Link to="/transactions" activeOptions={{ exact: true }} />}
        />
        {/* the month goes along; an account or a category picked on another screen does not */}
        <BarItem
          icon={IoSpeedometerOutline}
          activeIcon={IoSpeedometer}
          label={m.nav_budget()}
          active={Boolean(at({ to: "/budget", fuzzy: true }))}
          render={<Link to="/budget" search={{ month }} />}
        />
        <BarItem
          icon={IoPieChartOutline}
          activeIcon={IoPieChart}
          label={m.nav_breakdown()}
          active={Boolean(at({ to: "/analytics" }))}
          render={<Link to="/analytics" search={{ month, compare }} />}
        />
      </nav>
      <span className="flex flex-1 justify-center">
        <Button
          size="bar-action"
          aria-label={m.transactions_new()}
          onClick={() => {
            // Mobile browsers need the amount to mount and take focus within this tap.
            flushSync(onNewTransaction);
          }}
        >
          <IoAdd />
        </Button>
      </span>
    </div>
  );
}

function BarItem({
  icon,
  activeIcon = icon,
  label,
  active,
  render,
}: {
  icon: IconType;
  activeIcon?: IconType;
  label: string;
  active: boolean;
  /** The link to its screen. */
  render: React.ReactElement;
}) {
  const Icon = active ? activeIcon : icon;
  return (
    <Button
      variant="quiet"
      size="bar"
      className="flex-1"
      aria-current={active ? "page" : undefined}
      render={render}
      role="link"
      nativeButton={false}
    >
      <Icon />
      <span className="max-w-full truncate">{label}</span>
    </Button>
  );
}
