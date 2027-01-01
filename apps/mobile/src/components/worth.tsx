import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";
import { useRouter } from "expo-router";
import { View } from "react-native";

import { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDay, formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { fromUnits, money, subtractMoney } from "@aqmoney/core/lib/money.ts";
import type { NetWorthDay } from "@aqmoney/core/lib/net-worth.ts";
import { ACCOUNT_GROUPS, accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { scaleTicks } from "#/lib/chart.ts";
import { useWorth } from "@aqmoney/core/insights/use-insights.ts";
import type { Range } from "@aqmoney/core/insights/use-insights.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { AccountsCard, groupTitle } from "./account-groups.tsx";
import { Amount, whole } from "./amount.tsx";
import { CHART_HEIGHT, LineChart } from "./chart.tsx";
import { Icon } from "./icon.tsx";
import type { IconName } from "./icon.tsx";
import { Chevron, GUTTER, PressRow } from "./row.tsx";
import { Segmented } from "./segmented.tsx";
import { Group } from "./group.tsx";
import { Headline } from "./summary.tsx";
import { AppText } from "./text.tsx";

const PERIODS: Record<Range, () => string> = {
  month: m.range_1m,
  quarter: m.range_3m,
  year: m.range_1y,
  all: m.range_all,
};
const ORDER = ["month", "quarter", "year", "all"] as const;

/** What a group held on a day; with none, everything owned less everything owed. */
const worthOf = (day: NetWorthDay, group: AccountGroup | null) =>
  group === null ? day.total : (day.byGroup.get(group) ?? money(0, day.total.instrument));

/** The groups with anything in them on these days. */
const groupsIn = (days: ReadonlyArray<NetWorthDay>) =>
  ACCOUNT_GROUPS.filter((group) => days.some((day) => worthOf(day, group).units !== 0));

/**
 * What there is, how it changed and its line over a period of the reader's choice: of everything, or of one kind of
 * account with its accounts under it. One of those picked there takes the figure and the line over.
 */
export function Worth({
  group = null,
  range,
  onRange,
  children,
  ...props
}: ScreenProps & {
  /** Null for everything owned less everything owed. */
  group?: AccountGroup | null;
  range: Range;
  onRange: (range: Range) => void;
  /** What a page of everything goes on with. */
  children?: (days: ReadonlyArray<NetWorthDay>) => React.ReactNode;
}) {
  const { ledger } = props;
  const theme = useTheme();
  const locale = useLocale();
  const panel = useAccountsPanel(ledger);
  const [at, setAt] = useState<number | null>(null);
  const [picked, setPicked] = useState<string>();
  // one deleted, or moved to another group in its settings, is no longer in the list under the chart
  const found = ledger.accountsById.get(picked ?? "");
  const account = found && accountGroup(found) === group ? found : undefined;
  const { days, own } = useWorth(props, range, account);
  const concealed = useSelector(hiddenGroups.atom);
  const values = useMemo(
    () => (own ?? days ?? []).map((day) => worthOf(day, own ? null : group)),
    [own, days, group],
  );
  const { points, scale } = useMemo(() => {
    const heights = values.map((value) => fromUnits(value.units));
    const [highest, lowest] = [Math.max(...heights), Math.min(...heights)];
    return {
      points: heights.map((y, x) => ({ x, y })),
      scale: [
        // the foot of the chart
        { y: lowest, label: "" },
        ...scaleTicks(highest, lowest)
          .filter((y) => y - lowest > (highest - lowest) * 0.12)
          .map((y) => ({ y, label: formatCompact(y, locale) })),
      ],
    };
  }, [values, locale]);
  const last = values.length - 1;
  const now = at ?? last;
  const today = days?.at(-1);
  const [opening, shown] = [days?.[0], days?.[now]];
  const [before, value] = [values[0], values[now]];
  if (!days || !today || !opening || !shown || !before || !value) {
    return null;
  }
  // the whole sums every group, so it is dots while one of them is
  const hidden = (group === null ? groupsIn(days) : [group]).some((each) =>
    concealed.includes(each),
  );
  const change = whole(subtractMoney(value, before));
  const tone = hidden || change.units === 0 ? "muted" : change.units < 0 ? "negative" : "income";
  const name = account?.title ?? (group === null ? m.nav_networth() : null);
  const rows = panel.groups.find((each) => each.group === group);
  return (
    <>
      <Headline
        // the bar names the group
        label={(at === null && name) || formatDay(shown.date, locale)}
        value={whole(value)}
        ledger={ledger}
        hidden={hidden}
      >
        <View style={{ flexDirection: "row" }}>
          <Amount
            value={change}
            currency={ledger.currencyOf(ledger.currency)}
            size="sub"
            tone={tone}
            signed
            hidden={hidden}
            style={{ flexShrink: 1 }}
          />
          {/* until a day is picked, the control under the chart says since when */}
          {at !== null && (
            <AppText size="sub" tone="muted" fit style={{ flexShrink: 1 }}>
              {` · ${formatShortDate(opening.date, locale)}`}
            </AppText>
          )}
        </View>
      </Headline>
      <View style={{ height: CHART_HEIGHT, marginTop: 14, marginHorizontal: GUTTER - 8 }}>
        {!hidden && (
          <LineChart
            height={CHART_HEIGHT}
            domain={[0, last]}
            lines={[{ color: theme.text, points, filled: true }]}
            scale={scale}
            stamps={[
              { x: 0, label: formatShortDate(opening.date, locale) },
              ...(last > 0 ? [{ x: last, label: formatShortDate(today.date, locale) }] : []),
            ]}
            marks={[{ x: now, y: points[now]?.y ?? 0, color: theme.text }]}
            ruled={at !== null}
            onPick={setAt}
          />
        )}
      </View>
      <Segmented
        label={m.period_picker_label()}
        options={ORDER.map((value) => ({ value, label: PERIODS[value]() }))}
        value={range}
        onChange={(next) => {
          setAt(null);
          onRange(next);
        }}
        style={{ marginTop: 12, marginBottom: 12, marginHorizontal: GUTTER }}
      />
      {group !== null && rows && (
        <View style={{ paddingTop: 4, paddingBottom: 14 }}>
          <AccountsCard
            key={group}
            group={rows}
            debts={panel.debts}
            ledger={ledger}
            choice={{
              id: account?.id,
              // the one on show goes back to all of them
              onPick: ({ id }) => setPicked(id === account?.id ? undefined : id),
            }}
          />
        </View>
      )}
      {children?.(days)}
    </>
  );
}

/** What everything is made of: a row for each kind of account, and a tap opens it. */
export function WorthGroups({
  days,
  ledger,
}: Pick<ScreenProps, "ledger"> & { days: ReadonlyArray<NetWorthDay> }) {
  const router = useRouter();
  const theme = useTheme();
  const concealed = useSelector(hiddenGroups.atom);
  const today = days.at(-1);
  return (
    today && (
      <Group inset={GUTTER + 24 + 14} style={{ paddingTop: 4, paddingBottom: 14 }}>
        {groupsIn(days).map((group) => (
          <PressRow
            key={group}
            onPress={() => router.push({ pathname: "/net-worth/[group]", params: { group } })}
            style={{ minHeight: 52 }}
          >
            <View style={{ width: 24, alignItems: "center" }}>
              <Icon name={groupIcon[group]} size={20} color={theme.muted} />
            </View>
            <AppText numberOfLines={1} style={{ flex: 1 }}>
              {groupTitle[group]()}
            </AppText>
            <Amount
              value={whole(worthOf(today, group))}
              currency={ledger.currencyOf(ledger.currency)}
              hidden={concealed.includes(group)}
              style={{ maxWidth: "55%" }}
            />
            <Chevron />
          </PressRow>
        ))}
      </Group>
    )
  );
}

const groupIcon: Record<AccountGroup, IconName> = {
  accounts: "card",
  savings: "piggy-bank",
  debts: "person",
  loans: "hand-coins",
  reserves: "layers",
};
