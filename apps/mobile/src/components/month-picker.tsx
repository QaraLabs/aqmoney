import { MenuView } from "@react-native-menu/menu";
import type { MenuAction } from "@react-native-menu/menu";
import { Stack } from "expo-router";
import type { NativeStackHeaderItem } from "expo-router";
import { Pressable } from "react-native";

import { useFirstMonth } from "@aqmoney/core/hooks/use-first-month.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatMonth, formatShortMonth } from "@aqmoney/core/lib/format-date.ts";
import { isMonth, monthSchema, monthsBetween, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { useMonth } from "#/lib/view.ts";

import { Icon } from "./icon.tsx";
import { AppText } from "./text.tsx";

/** How far ahead a budget can be planned from here. */
export const BUDGET_AHEAD = 12;

/** The bar over a screen about a month: the month in the middle, which opens any other, and a step either way. */
export function MonthHeader({
  ledger,
  ahead = 0,
  action,
}: {
  ledger: Ledger;
  ahead?: number;
  /** Stands before the step forward. */
  action?: NativeStackHeaderItem;
}) {
  const { month: chosen, now, show } = useMonth(ledger);
  const first = useFirstMonth() ?? now;
  const last = shiftMonth(now, ahead);
  const month = chosen > last ? last : chosen;
  const pick = (next: Month) => {
    tick();
    show(next);
  };
  return (
    <Stack.Screen
      options={{
        title: "",
        headerTitleAlign: "center",
        headerTitle: () => (
          // with one more button beside it, only the short name fits in the middle
          <MonthMenu
            short={action !== undefined}
            month={month}
            first={first}
            last={last}
            onPick={pick}
          />
        ),
        unstable_headerLeftItems: () => [
          {
            type: "button",
            label: m.period_previous(),
            icon: { type: "sfSymbol", name: "chevron.left" },
            disabled: month <= first,
            onPress: () => pick(shiftMonth(month, -1)),
          },
        ],
        unstable_headerRightItems: () => [
          ...(action ? [action] : []),
          {
            type: "button",
            label: m.period_next(),
            icon: { type: "sfSymbol", name: "chevron.right" },
            disabled: month >= last,
            onPress: () => pick(shiftMonth(month, 1)),
          },
        ],
      }}
    />
  );
}

function MonthMenu({
  short,
  month,
  first,
  last,
  onPick,
}: {
  short: boolean;
  month: Month;
  first: Month;
  last: Month;
  onPick: (month: Month) => void;
}) {
  const locale = useLocale();
  const theme = useTheme();
  const months = monthsBetween(first < month ? first : month, last).reverse();
  const year = month.slice(0, 4);
  const of = (each: string): Array<MenuAction> =>
    months
      .filter((one) => one.startsWith(each))
      .map((one) => ({
        id: one,
        title: formatMonth(one, locale),
        state: one === month ? "on" : "off",
      }));
  // this year's months are at hand; the others are one step in
  const actions = [
    ...of(year),
    ...[...new Set(months.map((each) => each.slice(0, 4)))].flatMap((each): Array<MenuAction> =>
      each === year ? [] : [{ id: each, title: each, subactions: of(each) }],
    ),
  ];
  return (
    <MenuView
      actions={actions}
      onPressAction={({ nativeEvent: { event } }) => {
        if (isMonth(event)) {
          onPick(monthSchema.parse(event));
        }
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.month_picker_open({ month: formatMonth(month, locale) })}
        style={{ height: 44, flexDirection: "row", alignItems: "center", gap: 5 }}
      >
        <AppText weight="semibold" maxFontSizeMultiplier={1.2} numberOfLines={1}>
          {short ? formatShortMonth(month, locale) : formatMonth(month, locale)}
        </AppText>
        <Icon name="chevron-down" size={12} weight="bold" color={theme.muted} />
      </Pressable>
    </MenuView>
  );
}
