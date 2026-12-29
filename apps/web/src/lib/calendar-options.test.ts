import { locales } from "@aqmoney/core/shared/i18n/runtime.js";
import { describe, expect, it } from "vite-plus/test";

import { calendarOptions } from "./calendar-options.ts";

const now = new Date(2026, 11, 2, 15);

describe("the calendar", () => {
  it("gives the calendar the reader's language and a Monday-first week", () => {
    for (const locale of locales) {
      expect(calendarOptions(locale).locale.options?.weekStartsOn).toBe(1);
    }
    expect(calendarOptions("ru").formatters.formatCaption(new Date(2026, 11, 1))).toMatch(
      /^Декабрь 2026/,
    );
  });

  it("lets screen readers announce calendar navigation and the selected day in either language", () => {
    const english = calendarOptions("en").labels;
    const russian = calendarOptions("ru").labels;
    expect(english.labelNext()).toBe("Next month");
    expect(russian.labelNext()).toBe("Следующий месяц");
    expect(russian.labelPrevious()).toBe("Предыдущий месяц");
    const modifiers = { today: true, selected: true };
    expect(english.labelDayButton(now, modifiers)).toMatch(/^Today, .*2 December 2026, selected$/);
    expect(russian.labelDayButton(now, modifiers)).toMatch(/^Сегодня, .*2 декабря 2026.*выбрано$/);
  });
});
