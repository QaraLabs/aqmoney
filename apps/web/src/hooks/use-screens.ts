import {
  ArrowsLeftRightIcon,
  CalendarCheckIcon,
  ChartLineUpIcon,
  ChartPieSliceIcon,
  PiggyBankIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react";
import { linkOptions } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";

import { useScreenSearch } from "#/hooks/use-screen-search.ts";
import { screenOrder } from "#/lib/device-preferences.ts";
import { arrange, phoneBar, SCREENS } from "#/lib/layout.ts";
import { screenShortcuts } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

/**
 * The screens in the reader's order, which the rail, the phone's bar, the command menu and the
 * digit shortcuts all follow. Each link keeps what the screens share (`useScreenSearch`).
 */
export function useScreens() {
  const keep = useScreenSearch();
  const order = useSelector(screenOrder.atom);
  const screens = {
    overview: {
      label: m.nav_overview(),
      icon: SquaresFourIcon,
      link: linkOptions({ to: "/overview", search: keep.month }),
    },
    transactions: {
      label: m.nav_transactions(),
      icon: ArrowsLeftRightIcon,
      link: linkOptions({ to: "/transactions", search: { accounts: keep.accounts.accounts } }),
    },
    plan: {
      label: m.nav_plan(),
      icon: CalendarCheckIcon,
      link: linkOptions({ to: "/plan", search: keep.plan }),
    },
    analytics: {
      label: m.nav_breakdown(),
      icon: ChartPieSliceIcon,
      link: linkOptions({ to: "/analytics", search: keep.month }),
    },
    savings: {
      label: m.nav_savings(),
      icon: PiggyBankIcon,
      link: linkOptions({ to: "/savings", search: keep.savings }),
    },
    trends: {
      label: m.nav_trends(),
      icon: ChartLineUpIcon,
      link: linkOptions({ to: "/trends", search: keep.trends }),
    },
  };
  const bar = phoneBar(order);
  return arrange(order, SCREENS).map((id, index) => ({
    id,
    shortcut: screenShortcuts[index],
    onPhoneBar: bar.includes(id),
    ...screens[id],
  }));
}
