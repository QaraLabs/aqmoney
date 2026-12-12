import { useSelector } from "@tanstack/react-store";
import { useId } from "react";

import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { COMPARE_BASES, type CompareBase, type Comparison } from "#/lib/compare.ts";
import {
  formatComparedMonth,
  formatDayRange,
  formatMonth,
  formatMonthInText,
  formatMonthRange,
} from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { shiftMonth, shiftUnit, unitStart, type Month, type PeriodUnit } from "#/lib/month.ts";
import { unitComparedName, unitName } from "#/lib/period-label.ts";
import { shiftDate } from "#/lib/rates.ts";
import { m } from "#/shared/i18n/messages.js";

// What the period is compared with (DESIGN.md, Compare with), on Overview and Breakdown: a list in
// the period's picker, under the months, since it belongs to the month. Every comparison on the page
// follows it: the stats' changes, the spending chart's dashed line, Breakdown's total and What
// changed, whose captions name the base's days ("−12% vs 1–5 Nov"). Each option says which days it
// reads.
//
//   <MonthPicker … footer={<CompareOptions base={base} comparisons={…}
//     onBaseChange={(base) => navigate({ search: … })} />} />

const titles: Record<CompareBase, (inputs: { unit: PeriodUnit }) => string> = {
  previous: m.compare_previous,
  year: m.compare_year,
  typical: m.compare_typical,
};

/** The period a single base stands for, whether or not the ledger reaches back to it. */
const nominal = (month: Month, base: Exclude<CompareBase, "typical">, unit: PeriodUnit) =>
  base === "previous"
    ? shiftUnit(unitStart(month, unit), -1, unit)
    : shiftMonth(unitStart(month, unit), -12);

/** The days a running comparison reads of its one month: "1–5 Nov". */
const days = (c: Comparison, locale: string) => {
  const range = c.ranges[0];
  return range && formatDayRange(range.from, shiftDate(range.to, -1), locale);
};

const typicalMonths = (c: Comparison, locale: string) => {
  const first = c.months[0];
  const last = c.months.at(-1);
  if (!first || !last) return undefined;
  if (c.unit === "month") return formatMonthRange(first, last, locale);
  const name = unitName(first, c.unit, locale);
  return first === last ? name : `${name} – ${unitName(last, c.unit, locale)}`;
};

/**
 * The base after "vs" ("−12% vs …"), in the form the language needs there: "November", "ноября",
 * "November 2025", "1–5 Nov" while the month runs, "a typical month".
 */
export function comparedName(month: Month, c: Comparison, locale: string): string {
  if (c.base === "typical") return m.compare_typical_vs({ unit: c.unit });
  if (c.days !== undefined) {
    const running = days(c, locale);
    if (running) return running;
  }
  const base = nominal(month, c.base, c.unit);
  if (c.unit !== "month") return unitComparedName(base, c.unit, c.base === "year");
  const name = formatComparedMonth(base, locale);
  return c.base === "year" ? `${name} ${base.slice(0, 4)}` : name;
}

/** The base inside a sentence ("421 300 ₸ in November 2026", "… on 1–5 Nov", "… on average in Sep–Nov"). */
export function comparedPhrase(c: Comparison, locale: string): string | undefined {
  const first = c.months[0];
  if (!first) return undefined;
  if (c.base === "typical")
    return m.analytics_on_average({ months: typicalMonths(c, locale) ?? "" });
  const running = c.days !== undefined ? days(c, locale) : undefined;
  return running
    ? m.analytics_in_days({ days: running })
    : m.analytics_in_month({
        month:
          c.unit === "month" ? formatMonthInText(first, locale) : unitName(first, c.unit, locale),
      });
}

/** The base as a line's name on a chart: "November 2026", "1–5 Dec 2025", "Typical month". */
export function comparedLabel(c: Comparison, locale: string): string | undefined {
  const first = c.months[0];
  if (!first) return undefined;
  if (c.base === "typical") return m.compare_typical({ unit: c.unit });
  return (c.days !== undefined && days(c, locale)) || formatMonth(first, locale);
}

/** What an option reads: its days, or the months a typical month averages. */
function detail(c: Comparison, locale: string): string {
  const first = c.months[0];
  if (!first) return m.compare_nothing_earlier();
  if (c.base === "typical") return typicalMonths(c, locale) ?? "";
  return (c.days !== undefined && days(c, locale)) || unitName(first, c.unit, locale);
}

export function CompareOptions({
  base,
  comparisons,
  onBaseChange,
}: {
  base: CompareBase;
  /** What the month is compared with under each base. */
  comparisons: Record<CompareBase, Comparison>;
  onBaseChange: (base: CompareBase) => void;
}) {
  const locale = useSelector(localeAtom);
  const id = useId();
  const { unit } = comparisons.previous;
  // for a year the year before and "a year earlier" are one base
  const bases = unit === "year" ? COMPARE_BASES.filter((b) => b !== "year") : COMPARE_BASES;
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="type-label text-muted-foreground">
        {m.compare_label()}
      </span>
      <ToggleGroup
        aria-labelledby={id}
        orientation="vertical"
        spacing={1}
        value={[unit === "year" && base === "year" ? "previous" : base]}
        onValueChange={(next) => {
          // pressing the chosen base keeps it
          const picked = COMPARE_BASES.find((b) => next.includes(b));
          if (picked) onBaseChange(picked);
        }}
        className="w-full flex-col items-stretch"
      >
        {bases.map((value) => (
          <ToggleGroupItem key={value} value={value} className="justify-between gap-3">
            <span className="text-foreground">{titles[value]({ unit })}</span>
            <span className="min-w-0 text-right type-label font-normal whitespace-normal text-muted-foreground">
              {detail(comparisons[value], locale)}
            </span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
