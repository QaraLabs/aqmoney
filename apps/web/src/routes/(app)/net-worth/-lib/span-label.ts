import { formatDate, formatDayRange } from "@aqmoney/core/lib/format-date.ts";
import { formatAxisDate } from "@aqmoney/core/lib/format-number.ts";
import { unitName, unitTick } from "@aqmoney/core/lib/period-label.ts";

import type { Span, SpanUnit } from "./wealth.ts";

/** A span's name in a tooltip: the day, the week's days, or the month, quarter or year. */
export const spanName = (span: Span, unit: SpanUnit, locale: string): string =>
  unit === "day"
    ? formatDate(span.first, locale)
    : unit === "week"
      ? formatDayRange(span.first, span.last, locale)
      : unitName(span.month, unit, locale);

/** The same under the axis; a week goes by its first day. */
export const spanTick = (span: Span, unit: SpanUnit, locale: string): string =>
  unit === "day" || unit === "week"
    ? formatAxisDate(new Date(`${span.first}T00:00:00Z`), locale, "day")
    : unitTick(span.month, unit, locale);
