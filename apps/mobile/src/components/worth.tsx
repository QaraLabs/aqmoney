import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDay, formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { fromUnits, money, subtractMoney } from "@aqmoney/core/lib/money.ts";
import type { NetWorthDay } from "@aqmoney/core/lib/net-worth.ts";
import { ACCOUNT_GROUPS } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { scaleTicks } from "#/lib/chart.ts";
import { useWorth } from "#/lib/data.ts";
import type { Range, ScreenProps } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { Amount, whole } from "./amount.tsx";
import { LineChart } from "./chart.tsx";
import { GUTTER } from "./row.tsx";
import { Segmented } from "./segmented.tsx";
import { COLUMN, Figure } from "./summary.tsx";
import { AppText } from "./text.tsx";

export const PERIODS: Record<Range, { short: () => string; long: () => string }> = {
  month: { short: m.range_1m, long: m.period_1m },
  quarter: { short: m.range_3m, long: m.period_3m },
  year: { short: m.range_1y, long: m.period_1y },
  all: { short: m.range_all, long: m.period_all },
};
const ORDER = ["month", "quarter", "year", "all"] as const;
const HEIGHT = 200;

/** What a group held on a day; with none, everything owned less everything owed. */
export const worthOf = (day: NetWorthDay, group: AccountGroup | null) =>
  group === null ? day.total : (day.byGroup.get(group) ?? money(0, day.total.instrument));

/** The groups with anything in them on these days. */
export const groupsIn = (days: ReadonlyArray<NetWorthDay>) =>
  ACCOUNT_GROUPS.filter((group) => days.some((day) => worthOf(day, group).units !== 0));

/** What there is, how it changed and its line over a period of the reader's choice. */
export function Worth({
  group = null,
  onOpen,
  children,
  ...props
}: ScreenProps & {
  group?: AccountGroup | null;
  /** Opens what the figure is made of. */
  onOpen?: () => void;
  children: (days: ReadonlyArray<NetWorthDay>, range: Range) => React.ReactNode;
}) {
  const { ledger } = props;
  const theme = useTheme();
  const locale = useLocale();
  const [range, setRange] = useState<Range>("year");
  const [at, setAt] = useState<number | null>(null);
  const days = useWorth(props, range);
  const concealed = useSelector(hiddenGroups.atom);
  const { points, scale } = useMemo(() => {
    const values = (days ?? []).map((day) => fromUnits(worthOf(day, group).units));
    const [highest, lowest] = [Math.max(...values), Math.min(...values)];
    // a figure where the line starts would stand on it
    const clear = (y: number) => Math.abs(y - (values[0] ?? 0)) > (highest - lowest) * 0.12;
    return {
      points: values.map((y, x) => ({ x, y })),
      scale: scaleTicks(highest, lowest).flatMap((y) =>
        clear(y) ? [{ y, label: formatCompact(y, locale) }] : [],
      ),
    };
  }, [days, group, locale]);
  const last = (days?.length ?? 0) - 1;
  const now = at ?? last;
  const [opening, shown] = [days?.[0], days?.[now] ?? days?.[last]];
  if (!days || !opening || !shown) {
    return null;
  }
  // the whole sums every group, so it is dots while one of them is
  const hidden = (group === null ? groupsIn(days) : [group]).some((each) =>
    concealed.includes(each),
  );
  const change = whole(subtractMoney(worthOf(shown, group), worthOf(opening, group)));
  const tone = hidden || change.units === 0 ? "muted" : change.units < 0 ? "negative" : "income";
  return (
    <>
      <Pressable
        disabled={!onOpen}
        accessibilityRole={onOpen && "button"}
        onPress={onOpen}
        style={({ pressed }) => ({
          paddingTop: 12,
          paddingHorizontal: COLUMN,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Figure
          label={onOpen && at === null ? m.nav_networth() : formatDay(shown.date, locale)}
          leads={onOpen !== undefined}
          value={worthOf(shown, group)}
          ledger={ledger}
          hidden={hidden}
        />
        <View style={{ flexDirection: "row", paddingTop: 2 }}>
          <Amount
            value={change}
            currency={ledger.currencyOf(ledger.currency)}
            size="sub"
            tone={tone}
            signed
            hidden={hidden}
            style={{ flexShrink: 1 }}
          />
          <AppText size="sub" tone="muted" fit style={{ flexShrink: 1 }}>
            {` · ${at === null ? PERIODS[range].long() : formatShortDate(opening.date, locale)}`}
          </AppText>
        </View>
      </Pressable>
      <View style={{ height: HEIGHT, marginTop: 16, marginHorizontal: GUTTER - 8 }}>
        {!hidden && (
          <LineChart
            height={HEIGHT}
            domain={[0, last]}
            lines={[{ color: theme.text, points, filled: true }]}
            scale={scale}
            stamps={[
              { x: 0, label: formatShortDate(opening.date, locale) },
              ...(last > 0
                ? [{ x: last, label: formatShortDate(days[last]?.date ?? "", locale) }]
                : []),
            ]}
            marks={[{ x: now, y: points[now]?.y ?? 0, color: theme.text }]}
            ruled={at !== null}
            onPick={setAt}
          />
        )}
      </View>
      <Segmented
        label={m.period_picker_label()}
        options={ORDER.map((value) => ({ value, label: PERIODS[value].short() }))}
        value={range}
        onChange={(next) => {
          setAt(null);
          setRange(next);
        }}
        style={{ marginTop: 12, marginBottom: 24, marginHorizontal: GUTTER }}
      />
      {children(days, range)}
    </>
  );
}
