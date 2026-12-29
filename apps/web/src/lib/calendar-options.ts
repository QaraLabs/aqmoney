import { enGB } from "react-day-picker/locale/en-GB";
import { kk } from "react-day-picker/locale/kk";
import { ru } from "react-day-picker/locale/ru";
import type { Labels } from "react-day-picker";

import { m } from "@aqmoney/core/shared/i18n/messages.js";
import type { Locale } from "@aqmoney/core/shared/i18n/runtime.js";

import { formatMonthOfDate } from "@aqmoney/core/lib/format-date.ts";
import { dateFormat } from "@aqmoney/core/lib/intl.ts";

// Apart from format-date: the calendar's locale data (date-fns) loads only with a date picker.

/**
 * What the date picker's calendar needs for the reader's language: its own locale data (month
 * and weekday names, and the week starting on Monday, as it does in every language) and the
 * month heading written as `formatMonth` writes it. DayPicker's default ARIA phrases are
 * English even when its calendar uses Russian dates.
 */
export function calendarOptions(locale: Locale) {
  const options = { locale };
  const fullDate = dateFormat(locale, { dateStyle: "full" });
  const dayLabel = (date: Date, today = false) => {
    const formatted = fullDate.format(date);
    return today ? m.calendar_today({ date: formatted }, options) : formatted;
  };
  const labels = {
    labelPrevious: () => m.ui_previous_month({}, options),
    labelNext: () => m.ui_next_month({}, options),
    labelMonthDropdown: () => m.calendar_month({}, options),
    labelYearDropdown: () => m.calendar_year({}, options),
    labelWeekNumber: (number) => m.calendar_week({ number }, options),
    labelWeekNumberHeader: () => m.calendar_week_number({}, options),
    labelGridcell: (date, modifiers) => dayLabel(date, modifiers?.today),
    labelDayButton: (date, modifiers) => {
      const label = dayLabel(date, modifiers.today);
      return modifiers.selected ? m.calendar_selected({ date: label }, options) : label;
    },
  } satisfies Partial<Labels>;
  return {
    locale: { en: enGB, ru, kk }[locale],
    formatters: { formatCaption: (date: Date) => formatMonthOfDate(date, locale) },
    labels,
  };
}
