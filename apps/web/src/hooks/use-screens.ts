import {
  IoBarChart,
  IoCalendar,
  IoGrid,
  IoPieChart,
  IoSpeedometer,
  IoTelescope,
  IoRepeat,
  IoAlbums,
  IoCheckmarkDoneCircle,
} from "react-icons/io5";
import { SwapIcon } from "#/components/icons.tsx";
import { linkOptions } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { labs, screenOrder } from "@aqmoney/core/lib/device-preferences.ts";
import { shownScreens } from "@aqmoney/core/lib/layout.ts";
import { screenShortcuts } from "#/lib/shortcuts.ts";
import { wrappedSeasonYear } from "#/lib/wrapped-season.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/**
 * The screens in the reader's order, which the rail, the command menu and the
 * digit shortcuts all follow. Each link keeps what the screens share (`useScreenSearch`).
 */
export function useScreens() {
  const keep = useScreenSearch();
  const order = useSelector(screenOrder.atom);
  const on = useSelector(labs.atom);
  const screens = {
    overview: {
      label: m.nav_overview(),
      icon: IoGrid,
      link: linkOptions({ to: "/overview", search: keep.month }),
    },
    transactions: {
      label: m.nav_transactions(),
      icon: SwapIcon,
      link: linkOptions({ to: "/transactions", search: { accounts: keep.accounts.accounts } }),
    },
    budget: {
      label: m.nav_budget(),
      icon: IoSpeedometer,
      link: linkOptions({ to: "/budget", search: keep.budget }),
    },
    schedule: {
      label: m.nav_schedule(),
      icon: IoCalendar,
      link: linkOptions({ to: "/schedule", search: keep.accounts }),
    },
    analytics: {
      label: m.nav_breakdown(),
      icon: IoPieChart,
      link: linkOptions({ to: "/analytics", search: keep.month }),
    },
    networth: {
      label: m.nav_networth(),
      icon: IoBarChart,
      link: linkOptions({ to: "/net-worth", search: keep.networth }),
    },
    subscriptions: {
      label: m.nav_subscriptions(),
      icon: IoRepeat,
      link: linkOptions({ to: "/subscriptions", search: keep.accounts }),
    },
    events: {
      label: m.nav_events(),
      icon: IoAlbums,
      link: linkOptions({ to: "/events", search: keep.accounts }),
    },
    audit: {
      label: m.nav_audit(),
      icon: IoCheckmarkDoneCircle,
      link: linkOptions({ to: "/audit", search: keep.accounts }),
    },
    projections: {
      label: m.nav_projections(),
      icon: IoTelescope,
      link: linkOptions({ to: "/projections", search: keep.accounts }),
    },
  };
  return shownScreens(order, on).map((id, index) => ({
    id,
    shortcut: screenShortcuts[index],
    ...screens[id],
  }));
}

/** Year Wrapped while it is in season. It is not one of the screens: no shortcut, and no place in the sidebar. */
export function wrappedLink() {
  const today = new Date();
  const year = wrappedSeasonYear(today);
  if (year === undefined) {
    return undefined;
  }
  return {
    label: m.wrapped_title({ year: String(year) }),
    search: { year: year === today.getFullYear() ? undefined : year },
  };
}
