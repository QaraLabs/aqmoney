import { Link, useMatchRoute, useSearch } from "@tanstack/react-router";
import { flushSync } from "react-dom";
import type { IconType } from "react-icons";
import {
  IoAdd,
  IoPieChart,
  IoPieChartOutline,
  IoSpeedometer,
  IoSpeedometerOutline,
  IoWallet,
  IoWalletOutline,
} from "react-icons/io5";

import { SwapIcon } from "#/components/icons.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { soleAccount } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The bar along the bottom of a phone (DESIGN.md, Phones): the four screens it is opened for, and New
// transaction in the middle, under the thumb. Accounts leads to the rest: the other screens and
// Settings are on it, and an account's page belongs to it.
export function PhoneBar({ onNewTransaction }: { onNewTransaction: () => void }) {
  const at = useMatchRoute();
  const search = useSearch({ strict: false });
  const joined = useLedger().ledger?.joined;
  const { month, compare } = useScreenSearch().month;
  const onList = Boolean(at({ to: "/transactions" }));
  const account = onList && joined !== undefined && soleAccount(search, joined) !== undefined;
  const budget = Boolean(at({ to: "/budget" }));
  const breakdown = Boolean(at({ to: "/analytics" }));
  return (
    <nav
      aria-label={m.rail_label()}
      className="order-last flex shrink-0 items-center border-t border-outline bg-surface-raised px-1 pb-[env(safe-area-inset-bottom)]"
    >
      <BarItem
        icon={IoWalletOutline}
        activeIcon={IoWallet}
        label={m.accounts_title()}
        active={account || !(onList || budget || breakdown)}
        render={<Link to="/overview" />}
      />
      <BarItem
        icon={SwapIcon}
        label={m.nav_transactions()}
        active={onList && !account}
        // the router would light it on an account's page too, which is the same route
        render={<Link to="/transactions" activeOptions={{ exact: true }} />}
      />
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
      {/* the month goes along; an account or a category picked on another screen does not */}
      <BarItem
        icon={IoSpeedometerOutline}
        activeIcon={IoSpeedometer}
        label={m.nav_budget()}
        active={budget}
        render={<Link to="/budget" search={{ month }} />}
      />
      <BarItem
        icon={IoPieChartOutline}
        activeIcon={IoPieChart}
        label={m.nav_breakdown()}
        active={breakdown}
        render={<Link to="/analytics" search={{ month, compare }} />}
      />
    </nav>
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
