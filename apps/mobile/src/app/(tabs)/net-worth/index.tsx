import { useSelector } from "@tanstack/react-store";
import { Stack } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { fromUnits, money, roundUnits, subtractMoney } from "@aqmoney/core/lib/money.ts";
import type { NetWorthDay } from "@aqmoney/core/lib/net-worth.ts";
import { ACCOUNT_GROUPS } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { AccountGroups, groupTitle } from "#/components/account-groups.tsx";
import { Amount } from "#/components/amount.tsx";
import { LineChart } from "#/components/chart.tsx";
import { CARD_RADIUS } from "#/components/group.tsx";
import { GUTTER } from "#/components/row.tsx";
import { TabPage } from "#/components/screen.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { alpha } from "#/lib/color.ts";
import { useWorth } from "#/lib/data.ts";
import type { Range, ScreenProps } from "#/lib/data.ts";
import { tick } from "#/lib/haptics.ts";
import { cssColor, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

export default function NetWorthScreen() {
  return (
    <WithLedger>
      {(props) => (
        <>
          <Stack.Screen options={{ headerShown: false }} />
          <TabPage bare>
            <NetWorth {...props} />
          </TabPage>
        </>
      )}
    </WithLedger>
  );
}

const PERIODS: Record<Range, { short: () => string; long: () => string }> = {
  month: { short: m.range_1m, long: m.period_1m },
  quarter: { short: m.range_3m, long: m.period_3m },
  year: { short: m.range_1y, long: m.period_1y },
  all: { short: m.range_all, long: m.period_all },
};
const ORDER = ["month", "quarter", "year", "all"] as const;

const COLORS: Record<AccountGroup, string> = {
  accounts: "var(--category-2)",
  savings: "var(--category-3)",
  debts: "var(--category-5)",
  loans: "var(--category-8)",
  reserves: "var(--category-7)",
};

/** Everything owned less everything owed, over any period. A part picked under it takes the chart over. */
function NetWorth(props: ScreenProps) {
  const { ledger } = props;
  const theme = useTheme();
  const locale = useLocale();
  const panel = useAccountsPanel(ledger);
  const [range, setRange] = useState<Range>("year");
  const [open, setOpen] = useState<AccountGroup | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const worth = useWorth(props, range);
  const concealed = useSelector(hiddenGroups.atom);
  const main = ledger.currencyOf(ledger.currency);
  const shown = worth?.[at ?? worth.length - 1] ?? worth?.at(-1);
  const opening = worth?.[0];
  if (!worth || !shown || !opening) {
    return null;
  }
  const worthOf = (day: NetWorthDay, group: AccountGroup | null) =>
    group === null ? day.total : (day.byGroup.get(group) ?? money(0, ledger.currency));
  const parts = ACCOUNT_GROUPS.filter((group) =>
    worth.some((day) => worthOf(day, group).units !== 0),
  );
  // the whole sums every part, so it is dots while one of them is
  const hidden =
    open === null ? parts.some((group) => concealed.includes(group)) : concealed.includes(open);
  const change = subtractMoney(worthOf(shown, open), worthOf(opening, open));
  const tone = hidden || change.units === 0 ? "muted" : change.units < 0 ? "negative" : "income";
  const color =
    open !== null
      ? cssColor(COLORS[open], theme)
      : tone === "negative"
        ? theme.negative
        : theme.income;
  const pointsOf = (group: AccountGroup | null) =>
    worth.map((day, x) => ({ x, y: fromUnits(worthOf(day, group).units) }));
  const now = at ?? worth.length - 1;
  return (
    <View style={{ gap: 20, paddingTop: 20 }}>
      <View style={{ alignItems: "center", gap: 6, paddingHorizontal: GUTTER }}>
        <AppText tone="muted">{open === null ? m.nav_networth() : groupTitle[open]()}</AppText>
        <Amount value={worthOf(shown, open)} currency={main} size="display" hidden={hidden} />
        <View
          style={{
            flexDirection: "row",
            maxWidth: "100%",
            paddingHorizontal: 12,
            paddingVertical: 5,
            borderRadius: 14,
            backgroundColor: tone === "muted" ? theme.raised : alpha(theme[tone], 0.14),
          }}
        >
          <Amount
            value={{ ...change, units: roundUnits(change.units, 0) }}
            currency={main}
            size="label"
            weight="medium"
            tone={tone}
            signed
            hidden={hidden}
            style={{ flexShrink: 1 }}
          />
          <AppText size="label" weight="medium" tone={tone} fit style={{ flexShrink: 1 }}>
            {` · ${at === null ? PERIODS[range].long() : formatShortDate(shown.date, locale)}`}
          </AppText>
        </View>
      </View>

      {hidden ? (
        <View style={{ height: CHART }} />
      ) : (
        <LineChart
          height={CHART}
          domain={[0, worth.length - 1]}
          lines={[{ color, points: pointsOf(open), filled: true }]}
          marks={[{ x: now, y: fromUnits(worthOf(shown, open).units), color }]}
          ruled={at !== null}
          onPick={setAt}
        />
      )}
      <Segmented
        label={m.period_picker_label()}
        options={ORDER.map((value) => ({ value, label: PERIODS[value].short() }))}
        value={range}
        onChange={(next) => {
          setAt(null);
          setRange(next);
        }}
        style={{ marginHorizontal: GUTTER }}
      />

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: GUTTER }}>
        {parts.map((group) => {
          const dots = concealed.includes(group);
          const moved = subtractMoney(worthOf(shown, group), worthOf(opening, group));
          const on = group === open;
          return (
            <Pressable
              key={group}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                tick();
                setOpen(on ? null : group);
              }}
              style={({ pressed }) => ({
                flexGrow: 1,
                flexBasis: "45%",
                overflow: "hidden",
                paddingTop: 14,
                borderRadius: CARD_RADIUS,
                borderCurve: "continuous",
                borderWidth: 2,
                borderColor: on ? cssColor(COLORS[group], theme) : theme.surface,
                backgroundColor: theme.surface,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <View style={{ gap: 2, paddingHorizontal: 14 }}>
                <AppText size="sub" tone="muted" numberOfLines={1}>
                  {groupTitle[group]()}
                </AppText>
                <Amount
                  value={{
                    ...worthOf(shown, group),
                    units: roundUnits(worthOf(shown, group).units, 0),
                  }}
                  currency={main}
                  size="section"
                  hidden={dots}
                />
                <Amount
                  value={{ ...moved, units: roundUnits(moved.units, 0) }}
                  currency={main}
                  size="label"
                  signed={moved.units !== 0}
                  tone={
                    dots || moved.units === 0 ? "muted" : moved.units < 0 ? "negative" : "income"
                  }
                  hidden={dots}
                />
              </View>
              {dots ? (
                <View style={{ height: 52 }} />
              ) : (
                <LineChart
                  height={52}
                  domain={[0, worth.length - 1]}
                  lines={[
                    {
                      color: cssColor(COLORS[group], theme),
                      points: pointsOf(group),
                      filled: true,
                    },
                  ]}
                />
              )}
            </Pressable>
          );
        })}
      </View>

      {open !== null && <AccountGroups panel={panel} ledger={ledger} only={open} />}
    </View>
  );
}

const CHART = 200;
