import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { formatDate, formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { movementOf } from "@aqmoney/core/lib/ledger.ts";
import { dateOf, monthOf, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Agenda } from "@aqmoney/core/schedule/agenda.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { monthWeeks } from "#/lib/calendar.ts";
import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { IconButton } from "./button.tsx";
import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";

const DAY = 38;
const DOTS = 3;

/**
 * The month as a calendar, a dot for each plan on its day: income, expense, and in amber what was missed. A tap on a
 * day leaves only its plans in the list under it, and a second one brings the rest back.
 */
export function PlanCalendar({
  agenda,
  ledger,
  day: picked,
  onDay,
}: {
  agenda: Agenda;
  ledger: Ledger;
  day: string | null;
  onDay: (day: string | null) => void;
}) {
  const theme = useTheme();
  const locale = useLocale();
  const today = useToday();
  // a calendar goes by its own months, whatever day the reader's start on
  const [month, setMonth] = useState(() => monthOf(today));
  const dots = useMemo(() => {
    const byDay = new Map<string, Array<string>>();
    const planned = [...agenda.missed, ...agenda.days.flatMap((each) => each.transactions)];
    for (const t of planned) {
      const movement = movementOf(t, ledger.accountsById);
      const color =
        t.date < today
          ? theme.caution
          : movement === "income"
            ? theme.income
            : movement === "expense"
              ? theme.text
              : theme.transfer;
      byDay.set(t.date, [...(byDay.get(t.date) ?? []), color]);
    }
    return byDay;
  }, [agenda, ledger, today, theme]);
  const weeks = monthWeeks(month);
  const show = (by: number) => {
    tick();
    onDay(null);
    setMonth(shiftMonth(month, by));
  };
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
  return (
    <View style={{ paddingHorizontal: GUTTER, paddingTop: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <AppText size="section" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>
          {formatMonth(month, locale)}
        </AppText>
        <IconButton
          name="chevron-back"
          size={17}
          label={m.ui_previous_month()}
          color={theme.text}
          onPress={() => show(-1)}
        />
        <IconButton
          name="chevron-forward"
          size={17}
          label={m.ui_next_month()}
          color={theme.text}
          onPress={() => show(1)}
          style={{ marginRight: -12 }}
        />
      </View>
      <View style={{ flexDirection: "row", paddingBottom: 4 }} accessibilityElementsHidden>
        {/* any whole week names the days: this one starts on a Monday */}
        {Array.from({ length: 7 }, (_, i) => `2026-06-0${i + 1}`).map((each) => (
          <AppText key={each} size="caption" tone="muted" center fit style={{ flex: 1 }}>
            {weekday.format(dateOf(each))}
          </AppText>
        ))}
      </View>
      {weeks.map((week, index) => (
        <View key={index} style={{ flexDirection: "row" }}>
          {week.map((day, i) => {
            if (day === null) {
              return <View key={i} style={{ flex: 1 }} />;
            }
            const plans = dots.get(day) ?? [];
            const on = day === picked;
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={
                  plans.length > 0
                    ? `${formatDate(day, locale)}, ${m.plan_day_count({ count: plans.length })}`
                    : formatDate(day, locale)
                }
                onPress={() => {
                  tick();
                  onDay(on ? null : day);
                }}
                style={{ flex: 1, alignItems: "center", paddingBottom: 6 }}
              >
                <View
                  style={{
                    width: DAY,
                    height: DAY,
                    borderRadius: DAY / 2,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: on ? theme.primary : day === today ? theme.raised : undefined,
                  }}
                >
                  <AppText
                    figures
                    maxFontSizeMultiplier={1.2}
                    weight={plans.length > 0 || day === today ? "semibold" : "regular"}
                    tone={on ? "onPrimary" : plans.length > 0 || day === today ? "text" : "muted"}
                  >
                    {Number(day.slice(8))}
                  </AppText>
                </View>
                <View style={{ height: 5, flexDirection: "row", gap: 3 }}>
                  {plans.slice(0, DOTS).map((color, dot) => (
                    <View
                      key={dot}
                      style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: color }}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
