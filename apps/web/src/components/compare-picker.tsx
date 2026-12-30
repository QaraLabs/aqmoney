import { useSelector } from "@tanstack/react-store";
import { useId } from "react";

import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { COMPARE_BASES } from "@aqmoney/core/lib/compare.ts";
import type { CompareBase, Comparison } from "@aqmoney/core/lib/compare.ts";
import {
  formatComparedMonth,
  formatDayRange,
  formatMonth,
  formatMonthInText,
  formatMonthRange,
} from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { shiftMonth, shiftUnit, unitStart } from "@aqmoney/core/lib/month.ts";
import type { Month, PeriodUnit } from "@aqmoney/core/lib/month.ts";
import { unitComparedName, unitName } from "@aqmoney/core/lib/period-label.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The period picker offers an optional comparison. Press the selected base again to clear it.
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
  if (!first || !last) {
    return undefined;
  }
  if (c.unit === "month") {
    return formatMonthRange(first, last, locale);
  }
  const name = unitName(first, c.unit, locale);
  return first === last ? name : `${name} – ${unitName(last, c.unit, locale)}`;
};

/**
 * The base after "vs" ("−12% vs …"), in the form the language needs there: "November", "ноября",
 * "November 2025", "1–5 Nov" while the month runs, "a typical month".
 */
export function comparedName(month: Month, c: Comparison, locale: string): string {
  if (c.base === "typical") {
    return m.compare_typical_vs({ unit: c.unit });
  }
  if (c.days !== undefined) {
    const running = days(c, locale);
    if (running) {
      return running;
    }
  }
  const base = nominal(month, c.base, c.unit);
  if (c.unit !== "month") {
    return unitComparedName(base, c.unit, c.base === "year");
  }
  const name = formatComparedMonth(base, locale);
  return c.base === "year" ? `${name} ${base.slice(0, 4)}` : name;
}

/** The base inside a sentence ("421 300 ₸ in November 2026", "… on 1–5 Nov", "… on average in Sep–Nov"). */
export function comparedPhrase(c: Comparison, locale: string): string | undefined {
  const first = c.months[0];
  if (!first) {
    return undefined;
  }
  if (c.base === "typical") {
    return m.analytics_on_average({ months: typicalMonths(c, locale) ?? "" });
  }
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
  if (!first) {
    return undefined;
  }
  if (c.base === "typical") {
    return m.compare_typical({ unit: c.unit });
  }
  return (c.days !== undefined && days(c, locale)) || formatMonth(first, locale);
}

/** What an option reads: its days, or the months a typical month averages. */
function detail(c: Comparison, locale: string): string {
  const first = c.months[0];
  if (!first) {
    return m.compare_nothing_earlier();
  }
  if (c.base === "typical") {
    return typicalMonths(c, locale) ?? "";
  }
  return (c.days !== undefined && days(c, locale)) || unitName(first, c.unit, locale);
}

export function CompareOptions({
  base,
  comparisons,
  onBaseChange,
}: {
  /** The base compared with; none while the period stands alone. */
  base: CompareBase | undefined;
  /** What the month is compared with under each base. */
  comparisons: Record<CompareBase, Comparison>;
  onBaseChange: (base: CompareBase | undefined) => void;
}) {
  const locale = useSelector(localeAtom);
  const id = useId();
  const { unit } = comparisons.previous;
  // for a year the year before and "a year earlier" are one base
  const bases = unit === "year" ? COMPARE_BASES.filter((b) => b !== "year") : COMPARE_BASES;
  const chosen = unit === "year" && base === "year" ? "previous" : base;
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="px-1 type-label text-muted-foreground">
        {m.compare_label()}
      </span>
      <ToggleGroup
        aria-labelledby={id}
        orientation="vertical"
        spacing={1}
        value={chosen === undefined ? [] : [chosen]}
        onValueChange={(next) => {
          onBaseChange(COMPARE_BASES.find((b) => next.includes(b)));
        }}
        className="w-full flex-col items-stretch"
      >
        {bases.map((value) => (
          <ToggleGroupItem
            key={value}
            value={value}
            // a base the ledger does not reach back to; one already picked can still be cleared
            disabled={comparisons[value].months.length === 0 && value !== chosen}
            className="justify-between gap-3"
          >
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
