import { MenuView } from "@react-native-menu/menu";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { typeLabel } from "@aqmoney/core/filters/filter-labels.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { formatDayRange } from "@aqmoney/core/lib/format-date.ts";
import { monthRange, shiftMonth } from "@aqmoney/core/lib/month.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { activeFilters, TYPE_VALUES } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { CategoryPicker } from "#/editor/pickers.tsx";
import { tick } from "#/lib/haptics.ts";
import { cssColor, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { changeList, openAccount, setFilters, useList } from "#/lib/view.ts";
import type { ListView } from "#/lib/view.ts";

import { Group } from "./group.tsx";
import { Icon } from "./icon.tsx";
import { GUTTER, PressRow, RowText } from "./row.tsx";
import { Segmented } from "./segmented.tsx";
import { AppText } from "./text.tsx";

type Days = NonNullable<ListView["days"]>;

const ALL = "all";
const CUSTOM = "custom";

/** The stretches of time asked for most, each from today. */
function usePeriods(ledger: Ledger): ReadonlyArray<{ id: string; label: string; days: Days }> {
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  const month = (of: typeof now): Days => {
    const { from, to } = monthRange(of, startDay);
    return { from, to: shiftDate(to, -1) };
  };
  return [
    { id: "today", label: m.period_today(), days: { from: today, to: today } },
    { id: "month", label: m.period_month(), days: month(now) },
    { id: "last", label: m.period_last_month(), days: month(shiftMonth(now, -1)) },
    { id: "quarter", label: m.period_3m(), days: { from: shiftDate(today, -91), to: today } },
    { id: "year", label: m.period_1y(), days: { from: shiftDate(today, -365), to: today } },
  ];
}

/** What narrows the list of transactions: their kind, their category and their days. An account is picked over it. */
export function FilterBar({ ledger, searching }: { ledger: Ledger; searching: boolean }) {
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const { filters, days } = useList();
  const periods = usePeriods(ledger);
  const [picking, setPicking] = useState(false);
  const { types = [], categories = [], payees = [], uncategorised } = filters;
  const [type] = types;
  const [first] = categories;
  const tag = first === undefined ? undefined : ledger.tagsById.get(first);
  const period = days && periods.find((p) => p.days.from === days.from && p.days.to === days.to);
  // the account picked is marked in the row above, which a search takes away
  const account = openAccount(filters, ledger) !== undefined && !searching;
  const shown = [
    types.length > 0,
    categories.length > 0,
    uncategorised,
    payees.length > 0,
    account,
  ].filter(Boolean).length;
  // set somewhere else, as a balance's accounts are: only a reset names it
  const others = activeFilters(filters) - shown;
  const narrowed = days !== null || others > 0 || shown > (account ? 1 : 0);
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingHorizontal: GUTTER, paddingTop: 14 }}
      >
        <MenuView
          actions={[
            { id: ALL, title: m.range_all(), state: types.length === 0 ? "on" : "off" },
            ...TYPE_VALUES.map((each) => ({
              id: each,
              title: typeLabel(each),
              state: types.includes(each) ? ("on" as const) : ("off" as const),
            })),
          ]}
          onPressAction={({ nativeEvent: { event } }) => {
            tick();
            const next = TYPE_VALUES.find((each) => each === event);
            setFilters({ types: next && [next] });
          }}
        >
          <Pill
            label={type ? types.map(typeLabel).join(", ") : m.search_key_type()}
            on={type !== undefined}
          />
        </MenuView>
        <Pill
          label={
            uncategorised
              ? m.tx_filter_menu_uncategorised()
              : tag
                ? `${tag.title}${categories.length > 1 ? ` +${categories.length - 1}` : ""}`
                : m.editor_category()
          }
          on={tag !== undefined || uncategorised === true}
          color={tag && cssColor(categoryColor(tag, ledger.tagsById), theme)}
          onPress={() => setPicking(true)}
        />
        <MenuView
          actions={[
            { id: ALL, title: m.period_all(), state: days ? "off" : "on" },
            ...periods.map(({ id, label }) => ({
              id,
              title: label,
              state: id === period?.id ? ("on" as const) : ("off" as const),
            })),
            { id: CUSTOM, title: m.period_custom(), state: days && !period ? "on" : "off" },
          ]}
          onPressAction={({ nativeEvent: { event } }) => {
            tick();
            if (event === CUSTOM) {
              changeList({ days: days ?? periods.find((p) => p.id === "month")?.days ?? null });
              router.push("/period");
            } else {
              changeList({ days: periods.find((p) => p.id === event)?.days ?? null });
            }
          }}
        >
          <Pill
            label={
              period?.label ??
              (days ? formatDayRange(days.from, days.to, locale) : m.period_picker_label())
            }
            on={days !== null}
          />
        </MenuView>
        {payees.length > 0 && (
          <Pill
            closes
            on
            label={`${payees[0]}${payees.length > 1 ? ` +${payees.length - 1}` : ""}`}
            onPress={() => setFilters({ payees: undefined })}
          />
        )}
        {narrowed && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.tx_filters_reset()}
            hitSlop={8}
            onPress={() => {
              tick();
              changeList({ filters: account ? { accounts: filters.accounts } : {}, days: null });
            }}
            style={({ pressed }) => ({
              width: PILL,
              height: PILL,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.5 : 1,
            })}
          >
            <Icon name="close-circle" size={22} color={theme.muted} />
          </Pressable>
        )}
      </ScrollView>
      <Categories
        open={picking}
        ledger={ledger}
        onClose={() => setPicking(false)}
        value={categories}
        uncategorised={uncategorised === true}
      />
    </>
  );
}

/** The categories to show, of either side; or only what has none, to sort it out. */
function Categories({
  open,
  ledger,
  value,
  uncategorised,
  onClose,
}: {
  open: boolean;
  ledger: Ledger;
  value: Array<string>;
  uncategorised: boolean;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [side, setSide] = useState<"expense" | "income">("expense");
  return (
    <CategoryPicker
      open={open}
      side={side}
      value={value}
      ledger={ledger}
      creates={false}
      onClose={onClose}
      onChange={(ids) =>
        setFilters({ categories: ids.length > 0 ? ids : undefined, uncategorised: undefined })
      }
      top={
        <View style={{ gap: 14, marginHorizontal: -GUTTER }}>
          <Segmented
            label={m.editor_kind()}
            value={side}
            options={[
              { value: "expense", label: m.overview_expenses() },
              { value: "income", label: m.overview_income() },
            ]}
            onChange={setSide}
            style={{ marginHorizontal: GUTTER }}
          />
          <Group sheet>
            <PressRow
              accessibilityState={{ selected: uncategorised }}
              onPress={() => {
                tick();
                setFilters({
                  uncategorised: uncategorised ? undefined : true,
                  categories: undefined,
                });
              }}
            >
              <RowText title={m.tx_filter_menu_uncategorised()} />
              {uncategorised && (
                <Icon name="checkmark" size={18} weight="bold" color={theme.text} />
              )}
            </PressRow>
          </Group>
        </View>
      }
    />
  );
}

const PILL = 34;

/** A filter: its name while it is off, what it is set to while it is on. */
function Pill({
  label,
  on,
  color,
  closes = false,
  onPress,
}: {
  label: string;
  on: boolean;
  /** Of what it is set to. */
  color?: string | undefined;
  /** A tap takes it away. */
  closes?: boolean;
  /** Absent on one that stands inside a menu, which takes the tap itself. */
  onPress?: () => void;
}) {
  const theme = useTheme();
  const ink = !on ? theme.text : color ? theme.surface : theme.onPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ pressed }) => ({
        height: PILL,
        maxWidth: 220,
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingLeft: 14,
        paddingRight: 11,
        borderRadius: PILL / 2,
        backgroundColor: on ? (color ?? theme.primary) : theme.raised,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <AppText
        size="sub"
        weight="medium"
        maxFontSizeMultiplier={1.2}
        numberOfLines={1}
        style={{ color: ink, flexShrink: 1 }}
      >
        {label}
      </AppText>
      <Icon
        name={closes ? "close" : "chevron-down"}
        size={11}
        weight="bold"
        color={on ? ink : theme.muted}
      />
    </Pressable>
  );
}
