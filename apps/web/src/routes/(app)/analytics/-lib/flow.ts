import { PAYEE_CHILD } from "@aqmoney/core/lib/breakdown.ts";
import type { BreakdownGroup, MonthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import { ratio, subtractMoney, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";

// Cash flow (DESIGN.md, Breakdown): where the period's money came from and where it went, as the
// nodes and links of a Sankey. Sources flow into one total; it splits into what was kept and the
// expense categories, and those into their subcategories. Both sides add up to the total: spending
// more than came in takes the difference from the balance, and a category that got back more than
// it spent is a source of refunds, since a flow cannot be negative.

/** The most sources and categories drawn; the smaller ones share the last line. */
const MAX_SOURCES = 5;
const MAX_CATEGORIES = 8;
/** The least share of the total a subcategory needs for a line of its own. */
const MIN_SUBCATEGORY = 0.02;

export type FlowKind =
  | "income"
  | "balance"
  | "refunds"
  | "total"
  | "kept"
  | "expense"
  | "subcategory";

export interface FlowNode {
  readonly key: string;
  readonly kind: FlowKind;
  /** The income source or category: one group, or the several that share the last line. */
  readonly groups: ReadonlyArray<BreakdownGroup>;
  /** The subcategory; null for what is left of its category. */
  readonly tag: Tag | null;
  /** The category a subcategory belongs to. */
  readonly parent: string | null;
  readonly total: Money;
  /** Of everything that flowed. */
  readonly share: number;
}

export interface FlowLink {
  readonly key: string;
  readonly source: string;
  readonly target: string;
  readonly total: Money;
}

export interface CashFlow {
  readonly nodes: ReadonlyArray<FlowNode>;
  readonly links: ReadonlyArray<FlowLink>;
}

export const TOTAL = "total";

const link = (source: string, target: string, money: Money): FlowLink => ({
  key: `${source}>${target}`,
  source,
  target,
  total: money,
});

/** Null when nothing came in and nothing was spent. */
export function cashFlow(income: MonthBreakdown, expense: MonthBreakdown): CashFlow | null {
  const base = income.total.instrument;
  const sum = (list: ReadonlyArray<{ readonly total: Money }>) =>
    sumMoney(
      base,
      list.map((item) => item.total),
    );
  const inflow = income.groups.filter((g) => g.total.units > 0);
  const outflow = expense.groups.filter((g) => g.total.units > 0);
  const kept = subtractMoney(income.total, expense.total);
  // what the categories below zero give back, on whichever side it adds to
  const returned = subtractMoney(
    subtractMoney(sum(outflow), expense.total),
    subtractMoney(sum(inflow), income.total),
  );
  const total = sumMoney(base, [
    sum(inflow),
    ...(kept.units < 0 ? [{ ...kept, units: -kept.units }] : []),
    ...(returned.units > 0 ? [returned] : []),
  ]);
  if (total.units <= 0) {
    return null;
  }

  const node = (
    key: string,
    kind: FlowKind,
    money: Money,
    rest: Partial<Pick<FlowNode, "groups" | "tag" | "parent">> = {},
  ): FlowNode => ({
    key,
    kind,
    groups: [],
    tag: null,
    parent: null,
    total: money,
    share: ratio(money, total) ?? 0,
    ...rest,
  });
  const lines = (
    groups: ReadonlyArray<BreakdownGroup>,
    kind: "income" | "expense",
    most: number,
  ) => {
    const alone = groups.length > most ? groups.slice(0, most - 1) : groups;
    const rest = groups.slice(alone.length);
    return [
      ...alone.map((g) => node(`${kind}:${g.key}`, kind, g.total, { groups: [g] })),
      ...(rest.length > 0 ? [node(`${kind}:rest`, kind, sum(rest), { groups: rest })] : []),
    ];
  };

  const sources = [
    ...lines(inflow, "income", MAX_SOURCES),
    ...(kept.units < 0 ? [node("balance", "balance", { ...kept, units: -kept.units })] : []),
    ...(returned.units > 0 ? [node("refunds", "refunds", returned)] : []),
  ];
  const categories = lines(outflow, "expense", MAX_CATEGORIES);
  const uses = [
    ...(kept.units > 0 ? [node("kept", "kept", kept)] : []),
    ...categories,
    ...(returned.units < 0
      ? [node("refunds", "refunds", { ...returned, units: -returned.units })]
      : []),
  ];
  const subcategories = categories.flatMap((category) => {
    const [group, another] = category.groups;
    if (!group || another) {
      return [];
    }
    const { children } = group;
    // split by who was paid, or with a part that got money back: it stays whole
    if (children.some((c) => c.key.startsWith(PAYEE_CHILD) || c.total.units < 0)) {
      return [];
    }
    const drawn = children.filter(
      (c) => c.key !== group.key && (ratio(c.total, total) ?? 0) >= MIN_SUBCATEGORY,
    );
    if (drawn.length === 0) {
      return [];
    }
    const left = subtractMoney(group.total, sum(drawn));
    const parent = category.key;
    return [
      ...drawn.map((c) =>
        node(`${parent}/${c.key}`, "subcategory", c.total, { tag: c.tag, parent, groups: [group] }),
      ),
      ...(left.units > 0
        ? [node(`${parent}/rest`, "subcategory", left, { parent, groups: [group] })]
        : []),
    ];
  });

  return {
    nodes: [...sources, node(TOTAL, "total", total), ...uses, ...subcategories],
    links: [
      ...sources.map((n) => link(n.key, TOTAL, n.total)),
      ...uses.map((n) => link(TOTAL, n.key, n.total)),
      ...subcategories.map((n) => link(n.parent ?? TOTAL, n.key, n.total)),
    ],
  };
}

/** Whether a node or a link's end stays lit with `focused`: what flows into it and out of it. */
export function onPath(focused: FlowNode, node: FlowNode): boolean {
  return (
    focused.kind === "total" ||
    node.kind === "total" ||
    node.key === focused.key ||
    node.key === focused.parent ||
    node.parent === focused.key
  );
}
