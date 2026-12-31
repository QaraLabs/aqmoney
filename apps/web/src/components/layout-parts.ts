import { useSelector } from "@tanstack/react-store";

import {
  labs,
  hiddenParts,
  pageBlocks,
  resetPageBlocks,
} from "@aqmoney/core/lib/device-preferences.ts";
import type { PartsArea } from "@aqmoney/core/lib/device-preferences.ts";
import { arrange, PAGE_BLOCKS } from "@aqmoney/core/lib/layout.ts";
import type { BlockId, BlockPage } from "@aqmoney/core/lib/layout.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// What the reader can turn off, area by area: the page's blocks, the figures at the top of
// Overview, the sidebar's items and the accounts panel's groups. The right-click menus
// (`layout-menu.tsx`) and Settings, Layout list the same parts from here.

export interface LayoutPart {
  readonly id: string;
  readonly label: string;
  readonly shown: boolean;
  readonly show: (shown: boolean) => void;
}

export interface LayoutParts {
  readonly parts: ReadonlyArray<LayoutPart>;
  /** Something is hidden or moved, so there is a default to go back to. */
  readonly changed: boolean;
  readonly reset: () => void;
}

/** Whether a part of `area` is shown. */
export function useShown(area: PartsArea): (id: string) => boolean {
  const hidden = useSelector(hiddenParts.atom, (all) => all[area]);
  return (id) => !hidden?.includes(id);
}

const saveArea = (area: PartsArea, hidden: Array<string>) =>
  hiddenParts.set({ ...hiddenParts.atom.get(), [area]: hidden });

function useArea(area: PartsArea, labels: Record<string, string>): LayoutParts {
  const shown = useShown(area);
  const parts = Object.entries(labels).map(([id, label]) => ({
    id,
    label,
    shown: shown(id),
    show: (on: boolean) => {
      const hidden = (hiddenParts.atom.get()[area] ?? []).filter((h) => h !== id);
      saveArea(area, on ? hidden : [...hidden, id]);
    },
  }));
  return { parts, changed: parts.some((p) => !p.shown), reset: () => saveArea(area, []) };
}

/** The sidebar's items. Overview, New transaction and Settings always stay. */
export function useSidebarParts(showAccountsShortcut = true) {
  const on = useSelector(labs.atom);
  return useArea("sidebar", {
    ...(showAccountsShortcut && { accounts: m.accounts_title() }),
    transactions: m.nav_transactions(),
    schedule: m.nav_schedule(),
    budget: m.nav_budget(),
    networth: m.nav_networth(),
    ...(on.includes("projections") && { projections: m.nav_projections() }),
    ...(on.includes("subscriptions") && { subscriptions: m.nav_subscriptions() }),
    ...(on.includes("events") && { events: m.nav_events() }),
    ...(on.includes("audit") && { audit: m.nav_audit() }),
    analytics: m.nav_breakdown(),
    search: m.shortcut_search(),
  });
}

export const usePanelParts = () =>
  useArea("panel", {
    balance: m.accounts_balance(),
    accounts: m.accounts_group_accounts(),
    savings: m.accounts_group_savings(),
    debts: m.accounts_group_debts(),
    loans: m.accounts_group_loans(),
    reserves: m.accounts_group_reserves(),
  });

type BlockLabels = { [P in BlockPage]: () => Record<BlockId<P>, string> };

export const blockLabels: BlockLabels = {
  overview: () => ({
    figures: m.block_figures(),
    spending: m.block_spending_categories(),
    daily: m.block_spending_daily(),
    transactions: m.nav_transactions(),
    coming: m.overview_coming_up(),
  }),
  budget: () => ({
    safe: m.plan_safe(),
    expenses: m.overview_expenses(),
    income: m.overview_income(),
  }),
  analytics: () => ({
    summary: m.block_total(),
    chart: m.block_breakdown_chart(),
    changes: m.block_changes(),
    largest: m.block_largest(),
  }),
  networth: () => ({
    networth: m.block_net_worth(),
    growth: m.accounts_group_savings(),
    flow: m.worth_chart_flow(),
    loans: m.accounts_group_loans(),
    balances: m.block_balance_history(),
  }),
  projections: () => ({
    projection: m.projection_title(),
    plans: m.projection_plans(),
    runway: m.projection_runway(),
  }),
};

/** A page's blocks as the reader arranged them. `custom` is false until they change something. */
export function useBlocks<P extends BlockPage>(page: P) {
  const saved = useSelector(pageBlocks.atom, (all) => all[page]);
  const all: ReadonlyArray<BlockId<P>> = PAGE_BLOCKS[page];
  const order = arrange(saved?.order ?? [], all);
  const hidden = all.filter((id) => saved?.hidden.includes(id));
  const visible = order.filter((id) => !hidden.includes(id));
  const custom = hidden.length > 0 || order.some((id, i) => id !== all[i]);
  return { order, hidden, visible, custom };
}

/** Saves the order of a page's blocks and which are off. */
export const saveBlocks = (
  page: BlockPage,
  next: { order: Array<string>; hidden: Array<string> },
) => pageBlocks.set({ ...pageBlocks.atom.get(), [page]: next });

/** A page's blocks; Overview's figures one by one. */
export function useBlockParts<P extends BlockPage>(page: P): LayoutParts {
  const { order, hidden, custom } = useBlocks(page);
  const labels: Record<string, string> = blockLabels[page]();
  const figures = useArea("figures", {
    income: m.overview_income(),
    expenses: m.overview_expenses(),
    projected: m.period_end_title(),
  });
  const parts = order.flatMap((id): ReadonlyArray<LayoutPart> =>
    id === "figures"
      ? figures.parts
      : [
          {
            id,
            label: labels[id] ?? id,
            shown: !hidden.includes(id),
            show: (on) =>
              saveBlocks(page, {
                order,
                hidden: on ? hidden.filter((h) => h !== id) : [...hidden, id],
              }),
          },
        ],
  );
  return {
    parts,
    changed: custom || (page === "overview" && figures.changed),
    reset: () => {
      resetPageBlocks(page);
      if (page === "overview") {
        figures.reset();
      }
    },
  };
}
