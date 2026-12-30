import { defineChart, lineY, rect, text } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { sankeyDiagram } from "@tanstack/charts/network/sankey";
import type { SankeyNode } from "@tanstack/charts/network/sankey";
import { Chart } from "@tanstack/charts/react/tooltip";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useRef } from "react";

import { BREAKDOWN_HEIGHT, lineOf, subcategoryTint } from "@aqmoney/core/lib/breakdown-items.ts";
import type { BreakdownSlice } from "@aqmoney/core/lib/breakdown-items.ts";
import { SliceTooltip } from "#/components/breakdown/slice-tooltip.tsx";
import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { money } from "#/components/charts/chart-theme.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { MonthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import type { DateRange } from "@aqmoney/core/lib/compare.ts";
import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney } from "@aqmoney/core/lib/money.ts";
import type { PeriodUnit } from "@aqmoney/core/lib/month.ts";
import { rangeDays } from "@aqmoney/core/lib/period.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { cashFlow, onPath, TOTAL } from "../-lib/flow.ts";
import type { FlowLink, FlowNode } from "../-lib/flow.ts";

// Cash flow (DESIGN.md, Breakdown): a Sankey of the whole period, whichever side the page is on.
// Income on the left runs into one total, and out of it to what was kept and to the categories,
// largest first, and on to their subcategories. A ribbon takes the colour of where it goes. Pointing
// at a line lights its path; pressing a category opens its transactions.

const NODE = 8;
/** Under this width only the sources, the total and the categories fit. */
const NARROW = 640;
/** The least height of a line that holds its name and its amount under each other. */
const TWO_LINES = 30;

type LaidNode = SankeyNode<FlowNode, FlowLink, string>;

/** A ribbon's middle line: level at both ends, bending halfway. */
const ribbon = {
  line: (points: ReadonlyArray<readonly [number, number]>) => {
    const [from, to] = points;
    if (!from || !to) {
      return "";
    }
    const middle = (from[0] + to[0]) / 2;
    return `M${from[0]},${from[1]}C${middle},${from[1]},${middle},${to[1]},${to[0]},${to[1]}`;
  },
  area: () => "",
};

/** `name` cut to about `width` px at 13px; the tooltip has it whole. */
const fitted = (name: string, width: number) => {
  const most = Math.max(4, Math.floor(width / 7.2));
  return name.length > most ? `${name.slice(0, most - 1).trimEnd()}…` : name;
};

/** The filter that lists a line's transactions; null for a line that is not of categories. */
function transactionsOf(node: FlowNode): TransactionFilters | null {
  if (node.tag) {
    return { categories: [node.tag.id] };
  }
  const tags = node.groups.flatMap((g) => (g.tag ? [g.tag.id] : []));
  if (tags.length === node.groups.length && tags.length > 0) {
    return { categories: tags };
  }
  return node.groups.length === 1 && node.groups[0]?.key === "" ? { uncategorised: true } : null;
}

// a source is named after its line, every other one before it, over the ribbon that ends there
const isSource = (node: LaidNode) => node.incomingLinks.length === 0;
const nameX = (node: LaidNode) => (isSource(node) ? node.x1 + 8 : node.x0 - 8);
const anchor = (node: LaidNode) => (isSource(node) ? "start" : "end");

const twoLines = (node: LaidNode) => node.y1 - node.y0 >= TWO_LINES;

export function CashFlow({
  income,
  expense,
  unit,
  range,
  filters,
  ledger,
}: {
  income: MonthBreakdown;
  expense: MonthBreakdown;
  unit: PeriodUnit;
  /** The period's dates, as `unitRange` gives them. */
  range: DateRange;
  /** The page's filters, which the links to Transactions carry. */
  filters: TransactionFilters;
  ledger: Ledger;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const navigate = useNavigate();
  const currency = ledger.currencyOf(income.total.instrument);
  const flow = useMemo(() => cashFlow(income, expense), [income, expense]);

  const slices = useMemo(() => {
    const byKey = new Map<string, BreakdownSlice>();
    if (!flow) {
      return byKey;
    }
    const look = (node: FlowNode) => {
      const [group, another] = node.groups;
      const line = group && lineOf(node.kind === "income" ? income : expense, group, ledger);
      switch (node.kind) {
        case "total":
          return { label: m.savings_total(), color: money.muted };
        case "kept":
          return { label: m.analytics_kept(), color: money.income };
        case "balance":
          return { label: m.flow_from_balance(), color: money.negative };
        case "refunds":
          return { label: m.tx_filter_menu_refunds(), color: money.muted };
        case "subcategory": {
          const siblings = flow.nodes.filter((n) => n.parent === node.parent);
          return {
            label:
              node.tag?.title ??
              (siblings.length > 1
                ? m.breakdown_on_category({ category: line?.label ?? "" })
                : (line?.label ?? "")),
            color: subcategoryTint(
              line?.color ?? money.muted,
              siblings.indexOf(node),
              siblings.length,
            ),
          };
        }
        default:
          return !line || another
            ? {
                label: m.overview_more_rows({ count: node.groups.length }),
                color: "var(--chart-4)",
              }
            : // every source is income, so they share its colour
              { label: line.label, color: node.kind === "income" ? money.income : line.color };
      }
    };
    for (const node of flow.nodes) {
      byKey.set(node.key, {
        key: node.key,
        group: node.parent ?? node.key,
        tag: node.tag,
        domain: null,
        total: node.total,
        share: node.share,
        ...look(node),
      });
    }
    return byKey;
  }, [flow, income, expense, ledger]);

  // the line pointed at, which the focus states read as they paint
  const pointed = useRef<FlowNode | null>(null);
  const definition = useMemo(() => {
    if (!flow) {
      return null;
    }
    const colorOf = (key: string) => slices.get(key)?.color ?? money.muted;
    const amount = (node: FlowNode) =>
      `${formatMoney(node.total, currency, locale, { format })} · ${formatPercent(node.share, locale)}`;
    const byKey = new Map(flow.nodes.map((n) => [n.key, n]));
    /** Whether the pointed line's path runs through all of `keys`. */
    const lit = (...keys: ReadonlyArray<string>) => {
      const focused = pointed.current;
      return (
        focused !== null &&
        keys.every((key) => {
          const node = byKey.get(key);
          return node !== undefined && onPath(focused, node);
        })
      );
    };
    return defineChart(({ width }) => {
      const narrow = width < NARROW;
      const nodes = narrow ? flow.nodes.filter((n) => n.kind !== "subcategory") : flow.nodes;
      const drawn = new Set(nodes.map((n) => n.key));
      const deep = nodes.some((n) => n.kind === "subcategory");
      // between two columns, less the nodes and a gap at each end of a name
      const room = width / (deep ? 3 : 2) - NODE - 24;
      const layout = {
        nodes,
        links: flow.links.filter((l) => drawn.has(l.target)),
        nodeKey: "key",
        source: "source",
        target: "target",
        value: (l: FlowLink) => l.total.units,
        linkKey: "key",
        align: "left",
        nodeSort: null,
        linkSort: null,
        nodeWidth: NODE,
        nodePadding: 18,
        inset: { top: 8, bottom: 8 },
      } as const;
      return {
        marks: [
          // the ribbons and names, and over them the lines, which alone take the pointer and focus
          decorative(
            sankeyDiagram({
              ...layout,
              marks: (at) => {
                const [first, ...rest] = at.links.map((l) =>
                  lineY(
                    [
                      { x: l.x1, y: l.y1 },
                      { x: l.x2, y: l.y2 },
                    ],
                    {
                      id: String(l.key),
                      x: "x",
                      y: "y",
                      curve: ribbon,
                      stroke: colorOf(l.targetKey === TOTAL ? l.sourceKey : l.targetKey),
                      strokeOpacity: 0.3,
                      strokeWidth: Math.max(1, l.width),
                      lineCap: "butt",
                      states: [
                        {
                          when: () => !lit(l.sourceKey, l.targetKey),
                          style: { strokeOpacity: 0.08 },
                        },
                        {
                          when: () => lit(l.sourceKey, l.targetKey),
                          style: { strokeOpacity: 0.5 },
                        },
                      ],
                    },
                  ),
                );
                const names = text(at.nodes, {
                  x: nameX,
                  y: "y",
                  dy: (node) => (twoLines(node) ? -8 : 0),
                  text: (node) => fitted(slices.get(node.key)?.label ?? "", room),
                  key: "key",
                  anchor,
                  fill: "var(--on-surface)",
                  fontSize: 13,
                });
                const amounts = text(at.nodes.filter(twoLines), {
                  x: nameX,
                  y: "y",
                  dy: 9,
                  text: (node) => amount(node.data),
                  key: "key",
                  anchor,
                  fill: "var(--on-surface-variant)",
                  fontSize: 12,
                });
                return first ? [first, ...rest, names, amounts] : [names, amounts];
              },
            }),
          ),
          sankeyDiagram({
            ...layout,
            marks: (at) =>
              [
                rect(at.nodes, {
                  x1: "x0",
                  x2: "x1",
                  y1: "y0",
                  y2: "y1",
                  key: "key",
                  inset: 0,
                  radius: 2,
                  color: "key",
                  states: [{ when: (ctx) => !lit(ctx.datum.key), style: { opacity: 0.3 } }],
                }),
              ] as const,
          }),
        ],
        scales: { x: null, y: null },
        color: { domain: nodes.map((n) => n.key), range: nodes.map((n) => colorOf(n.key)) },
        guides: false,
        margin: 0,
        focusRing: false,
        maxFocusDistance: 160,
        tooltip: { use: tooltip, portal, anchor: "pointer", placement: ["right", "left", "top"] },
      };
    });
  }, [flow, slices, currency, locale, format]);

  if (!definition) {
    return <p className="text-muted-foreground">{m.overview_nothing({ unit })}</p>;
  }
  const days = rangeDays(range);
  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={BREAKDOWN_HEIGHT}
        initialWidth={960}
        ariaLabel={m.flow_label()}
        onFocusChange={(point) => {
          pointed.current = point?.datum.data ?? null;
        }}
        onSelect={(point) => {
          const search = point && transactionsOf(point.datum.data);
          if (search) {
            void navigate({
              to: "/transactions",
              search: { ...filters, ...search, from: days.first, to: days.last },
            });
          }
        }}
        renderTooltipBody={({ points }) => {
          const slice = points[0] && slices.get(points[0].datum.key);
          return slice ? <SliceTooltip slice={slice} currency={currency} tone="plain" /> : null;
        }}
      />
    </ChartFrame>
  );
}
