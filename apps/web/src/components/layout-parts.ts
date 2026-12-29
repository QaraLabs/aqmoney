import { useSelector } from "@tanstack/react-store";

import {
  hiddenParts,
  pageBlocks,
  resetPageBlocks,
  type PartsArea,
} from "#/lib/device-preferences.ts";
import {
  arrange,
  DEFAULT_HIDDEN,
  PAGE_BLOCKS,
  type BlockId,
  type BlockPage,
} from "#/lib/layout.ts";
import { m } from "#/shared/i18n/messages.js";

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
  readonly parts: readonly LayoutPart[];
  /** Something is hidden or moved, so there is a default to go back to. */
  readonly changed: boolean;
  readonly reset: () => void;
}

/** Whether a part of `area` is shown. */
export function useShown(area: PartsArea): (id: string) => boolean {
  const hidden = useSelector(hiddenParts.atom, (all) => all[area]);
  return (id) => !hidden?.includes(id);
}

const saveArea = (area: PartsArea, hidden: string[]) =>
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
export const useSidebarParts = (showAccountsShortcut = true) =>
  useArea("sidebar", {
    ...(showAccountsShortcut && { accounts: m.accounts_title() }),
    transactions: m.nav_transactions(),
    plan: m.nav_plan(),
    savings: m.nav_savings(),
    analytics: m.nav_breakdown(),
    trends: m.nav_trends(),
    search: m.shortcut_search(),
  });

export const usePanelParts = () =>
  useArea("panel", {
    balance: m.accounts_balance(),
    accounts: m.accounts_group_accounts(),
    savings: m.accounts_group_savings(),
    debts: m.accounts_group_debts(),
    loans: m.accounts_group_loans(),
    reserves: m.accounts_group_reserves(),
  });

export const blockLabels: { [P in BlockPage]: () => Record<BlockId<P>, string> } = {
  overview: () => ({
    figures: m.block_figures(),
    spending: m.block_spending_categories(),
    daily: m.block_spending_daily(),
    transactions: m.nav_transactions(),
    coming: m.overview_coming_up(),
  }),
  plan: () => ({
    safe: m.plan_safe(),
    budget: m.plan_budget(),
    trajectory: m.plan_trajectory_title(),
  }),
  analytics: () => ({
    summary: m.block_total(),
    chart: m.block_breakdown_chart(),
    changes: m.block_changes(),
    largest: m.block_largest(),
  }),
  savings: () => ({
    growth: m.block_savings_total(),
    accounts: m.block_savings_accounts(),
    changes: m.block_changes(),
    movements: m.savings_movements(),
  }),
  trends: () => ({
    networth: m.block_net_worth(),
    cashflow: m.analytics_cashflow(),
    forecast: m.block_forecast(),
    balances: m.block_balance_history(),
    loans: m.accounts_group_loans(),
  }),
};

/** A page's blocks as the reader arranged them. `custom` is false until they change something. */
export function useBlocks<P extends BlockPage>(page: P) {
  const saved = useSelector(pageBlocks.atom, (all) => all[page]);
  const all: readonly BlockId<P>[] = PAGE_BLOCKS[page];
  const off: readonly string[] = DEFAULT_HIDDEN[page] ?? [];
  const order = arrange(saved?.order ?? [], all);
  const hidden = all.filter((id) => (saved?.hidden ?? off).includes(id));
  const visible = order.filter((id) => !hidden.includes(id));
  const custom =
    all.some((id) => hidden.includes(id) !== off.includes(id)) ||
    order.some((id, i) => id !== all[i]);
  return { order, hidden, visible, custom };
}

/** Saves the order of a page's blocks and which are off. */
export const saveBlocks = (page: BlockPage, next: { order: string[]; hidden: string[] }) =>
  pageBlocks.set({ ...pageBlocks.atom.get(), [page]: next });

/**
 * A page's blocks; Overview's figures one by one. `only` keeps those on the open tab of a page that
 * has tabs.
 */
export function useBlockParts<P extends BlockPage>(
  page: P,
  only?: readonly BlockId<P>[],
): LayoutParts {
  const { order, hidden, custom } = useBlocks(page);
  const labels: Record<string, string> = blockLabels[page]();
  const figures = useArea("figures", {
    income: m.overview_income(),
    expenses: m.overview_expenses(),
    projected: m.period_end_title(),
  });
  const parts = order
    .filter((id) => !only || only.includes(id))
    .flatMap((id): readonly LayoutPart[] =>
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
      if (page === "overview") figures.reset();
    },
  };
}
