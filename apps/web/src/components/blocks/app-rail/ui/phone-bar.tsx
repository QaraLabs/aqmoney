import { Link, useMatchRoute } from "@tanstack/react-router";
import { flushSync } from "react-dom";
import { IoAdd, IoHome, IoPieChart, IoWallet } from "react-icons/io5";

import { Button } from "#/components/ui/button.tsx";
import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The bar of a phone (DESIGN.md, Phones), as the iPhone app has it: the three screens it is opened for on one piece
// of glass over the page, and New transaction on another beside it, under the thumb. The other screens are at the end
// of Insights, and light none of them.
export function PhoneBar({ onNewTransaction }: { onNewTransaction: () => void }) {
  const at = useMatchRoute();
  const { month } = useScreenSearch().month;
  const tabs = [
    {
      icon: IoHome,
      label: m.tab_home(),
      active: Boolean(at({ to: "/transactions" })),
      // the whole of it again from an account's page, which is the same route
      render: <Link to="/transactions" activeOptions={{ exact: true }} />,
    },
    // the month goes along; an account or a category picked on another screen does not
    {
      icon: IoWallet,
      label: m.nav_budget(),
      active: Boolean(at({ to: "/budget", fuzzy: true })),
      render: <Link to="/budget" search={{ month }} />,
    },
    {
      icon: IoPieChart,
      label: m.tab_insights(),
      active: Boolean(at({ to: "/insights" })),
      render: <Link to="/insights" />,
    },
  ];
  const open = tabs.findIndex(({ active }) => active);
  const place: React.CSSProperties & Record<"--at", string> = { "--at": `${open * 100}%` };
  return (
    <div className="absolute inset-x-4 bottom-dock z-30 flex gap-3">
      <nav
        aria-label={m.rail_label()}
        className="material grid h-15.5 flex-1 grid-cols-3 rounded-full p-1"
      >
        {/* under the one that is open, and on its way to the next */}
        {open >= 0 && (
          <span
            aria-hidden
            className="col-start-1 row-start-1 translate-x-(--at) rounded-full bg-surface-raised transition-transform duration-260 ease-out motion-reduce:transition-none"
            style={place}
          />
        )}
        {tabs.map(({ icon: Icon, label, active, render }, index) => (
          <Button
            key={label}
            variant="quiet"
            size="bar"
            className="relative row-start-1"
            style={{ gridColumnStart: index + 1 }}
            aria-current={active ? "page" : undefined}
            render={render}
            role="link"
            nativeButton={false}
          >
            <Icon />
            <span className="max-w-full truncate">{label}</span>
          </Button>
        ))}
      </nav>
      <Button
        variant="glass"
        size="bar-action"
        aria-label={m.transactions_new()}
        onClick={() => {
          // Mobile browsers need the amount to mount and take focus within this tap.
          flushSync(onNewTransaction);
        }}
      >
        <IoAdd />
      </Button>
    </div>
  );
}
