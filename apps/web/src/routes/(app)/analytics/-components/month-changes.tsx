import { useSelector } from "@tanstack/react-store";

import { lineOf } from "#/components/breakdown/items.ts";
import { LineChip } from "#/components/breakdown/line-chip.tsx";
import { Sparkline } from "#/components/charts/sparkline.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { BreakdownGroup, MonthBreakdown } from "#/lib/breakdown.ts";
import { formatChange } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { Money } from "#/lib/money.ts";
import type { Month } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  lineTrends,
  TREND_PATTERNS,
  type LineTrend,
  type TrendPattern,
} from "../-lib/line-trends.ts";

// What changed (DESIGN.md, Breakdown): every line of the last six months, grouped by the shape of
// those months (growing, falling, up and down, steady), each with its months as a sparkline up to
// the chosen one and its change against what the month is compared with, in its money colour: green where it is
// good news (less spending, more income), plain ink where it is not. Nothing is left out, and one
// line takes one row of the card's full width, so its name is read whole; the card is as long as
// its lines.

const headings: Record<TrendPattern, () => string> = {
  growing: m.analytics_trend_growing,
  falling: m.analytics_trend_falling,
  volatile: m.analytics_trend_volatile,
  steady: m.analytics_trend_steady,
};

export function MonthChanges({
  months,
  selected,
  breakdown: b,
  compared,
  comparedName,
  sameDays,
  selectedGroup,
  onSelectGroup,
  ledger,
}: {
  /** Consecutive periods, oldest first, with `selected` among them. */
  months: readonly MonthBreakdown[];
  selected: Month;
  /** The chosen month's breakdown, which names and colours the lines. */
  breakdown: MonthBreakdown;
  /** Each line's total in what the month is compared with (`periodTotals`). */
  compared: ReadonlyMap<string, Money>;
  /** That base as the title names it: "November", "a typical month". */
  comparedName: string;
  /** The months are cut to the days the running month has had (`sameDays`), as the caption says. */
  sameDays: boolean;
  /** Currently highlighted group key in the trend chart, if any. */
  selectedGroup?: string | null;
  onSelectGroup?: (key: string) => void;
  ledger: Ledger;
}) {
  const locale = useSelector(localeAtom);
  const trends = lineTrends(months, selected, compared);
  const sections = TREND_PATTERNS.map((pattern) => ({
    pattern,
    lines: trends.filter((t) => t.pattern === pattern),
  })).filter((s) => s.lines.length > 0);
  // Highlight the biggest absolute shift with a percentage change as a quick narrative callout.
  const highlight = trends
    .filter((t) => t.change !== null && t.delta.units !== 0)
    .sort((a, b) => Math.abs(b.delta.units) - Math.abs(a.delta.units))[0];
  const highlightLine = highlight ? lineOf(b, highlight.group, ledger) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.analytics_changed_vs({ month: comparedName })}</CardTitle>
        <CardDescription>
          {sameDays
            ? m.analytics_trend_caption_days({ unit: b.unit })
            : m.analytics_trend_caption({ unit: b.unit })}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {highlight && highlightLine && highlight.change !== null && (
          <button
            type="button"
            onClick={() => onSelectGroup?.(highlight.group.key)}
            className="flex items-center gap-3 rounded-2xl bg-muted px-3.5 py-2.5 text-left type-label transition-colors hover:bg-accent"
          >
            <LineChip slice={highlightLine} color={highlightLine.color} ledger={ledger} />
            <span className="min-w-0 flex-1 text-foreground">
              {m.analytics_highlight_shift({
                name: highlightLine.label,
                change: formatChange(highlight.change, locale),
                month: comparedName,
              })}
            </span>
          </button>
        )}
        {sections.length === 0 ? (
          <p className="type-body text-faint">{m.analytics_nothing_changed()}</p>
        ) : (
          sections.map((section) => (
            <section key={section.pattern} className="flex min-w-0 flex-col gap-1">
              <h3 className="type-label font-normal text-muted-foreground">
                {headings[section.pattern]()}
              </h3>
              <ul className="-mx-3 flex flex-col">
                {section.lines.map((t) => (
                  <li key={t.group.key} className="min-w-0">
                    <Change
                      trend={t}
                      breakdown={b}
                      ledger={ledger}
                      locale={locale}
                      selected={selectedGroup === t.group.key}
                      onSelect={onSelectGroup ? () => onSelectGroup(t.group.key) : undefined}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </CardContent>
    </Card>
  );
}

function Change({
  trend: t,
  breakdown: b,
  ledger,
  locale,
  selected,
  onSelect,
}: {
  trend: LineTrend<BreakdownGroup>;
  breakdown: MonthBreakdown;
  ledger: Ledger;
  locale: string;
  selected?: boolean;
  onSelect?: (() => void) | undefined;
}) {
  const line = lineOf(b, t.group, ledger);
  // more spending is not good news; more income is
  const good = b.kind === "income" ? t.delta.units > 0 : t.delta.units < 0;
  return (
    <Row
      density="compact"
      selected={selected}
      render={onSelect ? <button type="button" onClick={onSelect} /> : undefined}
    >
      <LineChip slice={line} color={line.color} ledger={ledger} />
      <RowContent>
        <RowTitle>{line.label}</RowTitle>
      </RowContent>
      <Sparkline values={t.series} color={line.color} width={96} height={28} className="shrink-0" />
      <RowTrailing className="min-w-28">
        <Amount
          value={t.delta}
          currency={ledger.currencyOf(t.delta.instrument)}
          tone={good ? "income" : "plain"}
          signed
        />
        {t.change !== null && t.delta.units !== 0 && (
          <RowDescription className="tabular-nums">{formatChange(t.change, locale)}</RowDescription>
        )}
      </RowTrailing>
    </Row>
  );
}
