import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { lineOf } from "@aqmoney/core/lib/breakdown-items.ts";
import { CREDIT_PAYMENTS_KEY, foldGroups } from "@aqmoney/core/lib/breakdown.ts";
import type { BreakdownGroup, BreakdownKind, MonthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import {
  formatComparedMonth,
  formatMonth,
  formatMonthRange,
} from "@aqmoney/core/lib/format-date.ts";
import { formatChange, formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { averageMoney, fromUnits, money, ratio } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import { unitTick } from "@aqmoney/core/lib/period-label.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, useMoneyText, whole } from "#/components/amount.tsx";
import { Donut, ICON, MonthBars } from "#/components/chart.tsx";
import type { Slice } from "#/components/chart.tsx";
import { CategoryChip, Chip } from "#/components/glyphs.tsx";
import { ChartCard, Group } from "#/components/group.tsx";
import { MonthHeader } from "#/components/month-picker.tsx";
import { Chevron, GUTTER, PressRow, RowText } from "#/components/row.tsx";
import { TabPage } from "#/components/screen.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { useAnalytics } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { tick } from "#/lib/haptics.ts";
import { cssColor, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { useMonth } from "#/lib/view.ts";

export default function AnalyticsScreen() {
  return (
    <WithLedger>
      {(props) => (
        <>
          <MonthHeader ledger={props.ledger} />
          <Analytics {...props} />
        </>
      )}
    </WithLedger>
  );
}

/** The ring's last slice, when there are more categories than it has room for. */
const REST = "rest";
const SLICES = 8;
const DISC = 48;

/** The month as a ring of its categories over its year. A category picked in it is all the screen is about. */
function Analytics(props: ScreenProps) {
  const { ledger } = props;
  const theme = useTheme();
  const router = useRouter();
  const locale = useLocale();
  const text = useMoneyText(ledger);
  const { month: chosen, now, show } = useMonth(ledger);
  // Budget plans ahead with the same month, and there is nothing to analyse there yet
  const month = chosen > now ? now : chosen;
  const [kind, setKind] = useState<BreakdownKind>("expense");
  const [wanted, setPicked] = useState<string | null>(null);
  const data = useAnalytics(props, month, kind);
  if (!data) {
    return null;
  }
  const { shown, before, year } = data;
  const main = ledger.currencyOf(ledger.currency);
  const lineFor = (group: BreakdownGroup, of: MonthBreakdown = shown) => lineOf(of, group, ledger);
  const sliceOf = (group: BreakdownGroup, of: MonthBreakdown): Slice => ({
    key: group.key,
    amount: fromUnits(group.total.units),
    color: cssColor(lineFor(group, of).color, theme),
  });
  // more came back than was spent there: no part of the ring
  const groups = shown.groups.filter((group) => group.total.units > 0);
  const { top, rest } = foldGroups({ ...shown, groups }, SLICES);
  const slices = [
    ...top.map((group) => sliceOf(group, shown)),
    ...(rest
      ? [{ key: REST, amount: fromUnits(rest.total.units), color: theme.faint } satisfies Slice]
      : []),
  ];
  // the choice stays through the months, also where it has nothing
  const open = groups.find((group) => group.key === wanted);
  const picked = open?.key ?? null;
  const pick = (key: string | null) =>
    setPicked(key === picked || key === REST || key === null ? null : key);
  const totalIn = (of: MonthBreakdown) =>
    picked === null
      ? of.total
      : (of.groups.find((group) => group.key === picked)?.total ?? money(0, ledger.currency));

  const about = open ?? shown;
  const averaged = year.filter((each) => data.whole(each.month));
  const average = averageMoney(ledger.currency, averaged.map(totalIn));
  const [first, last] = [averaged[0]?.month, averaged.at(-1)?.month];
  const versus = (change: number | null) =>
    change !== null &&
    before !== undefined &&
    m.overview_vs({
      change: formatChange(change, locale),
      month: formatComparedMonth(before, locale),
    });
  const chip = (group: BreakdownGroup, size: number) =>
    group.tag ? (
      <CategoryChip tag={group.tag} ledger={ledger} size={size} />
    ) : (
      <Chip
        size={size}
        color={cssColor(lineFor(group).color, theme)}
        ink={theme.surface}
        icon={group.key === CREDIT_PAYMENTS_KEY ? "hand-coins" : "receipt"}
      />
    );
  return (
    <TabPage>
      <View style={{ gap: 20, paddingTop: 12 }}>
        <Segmented
          label={m.analytics_kind()}
          options={[
            { value: "expense", label: m.overview_expenses() },
            { value: "income", label: m.overview_income() },
          ]}
          value={kind}
          onChange={(next) => {
            setPicked(null);
            setKind(next);
          }}
          style={{ marginHorizontal: GUTTER }}
        />
        <Donut
          size={292}
          slices={slices}
          picked={picked}
          onPick={pick}
          icon={(key) => {
            const group = top.find((each) => each.key === key);
            return group ? chip(group, ICON) : null;
          }}
        >
          <AppText tone="muted" numberOfLines={1}>
            {open
              ? lineFor(open).label
              : kind === "expense"
                ? m.overview_expenses()
                : m.overview_income()}
          </AppText>
          <Amount
            value={whole(about.total)}
            currency={main}
            size="display"
            style={{ fontSize: 30, lineHeight: 36 }}
          />
          <AppText size="label" tone="muted" center numberOfLines={2}>
            {versus(about.change) || ""}
          </AppText>
        </Donut>

        <ChartCard>
          {average && first && last && (
            <AppText size="label" tone="muted" fit>
              {`${text(whole(average))} ${m.analytics_on_average({ months: formatMonthRange(first, last, locale) })}`}
            </AppText>
          )}
          <MonthBars
            height={120}
            selected={month}
            bars={year.map((each) => ({
              key: each.month,
              parts: each.groups.flatMap((group) =>
                group.total.units > 0 && (picked === null || group.key === picked)
                  ? [sliceOf(group, each)]
                  : [],
              ),
              tick: unitTick(each.month, "month", locale),
              label: `${formatMonth(each.month, locale)}: ${text(totalIn(each))}`,
            }))}
            onPick={(key) => show(monthSchema.parse(key))}
          />
        </ChartCard>

        <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 14, paddingHorizontal: 8 }}>
          {groups.map((group) => {
            const on = group.key === picked;
            return (
              <Pressable
                key={group.key}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${lineFor(group).label}, ${text(group.total)}`}
                onPress={() => {
                  tick();
                  pick(group.key);
                }}
                style={{
                  width: "20%",
                  alignItems: "center",
                  gap: 5,
                  opacity: picked === null || on ? 1 : 0.4,
                }}
              >
                {chip(group, DISC)}
                <View style={{ alignSelf: "stretch", paddingHorizontal: 3 }}>
                  <AppText size="caption" center numberOfLines={1}>
                    {lineFor(group).label}
                  </AppText>
                  <AppText size="caption" tone="muted" figures center>
                    {group.share === null ? "" : formatPercent(group.share, locale)}
                  </AppText>
                </View>
              </Pressable>
            );
          })}
        </View>

        {open ? (
          open.tag && (
            <Group inset={GUTTER + 38 + 14}>
              <PressRow
                style={{ minHeight: 60 }}
                onPress={() =>
                  router.push({
                    pathname: "/category/[id]",
                    params: { id: open.key, month, kind },
                  })
                }
              >
                {chip(open, 38)}
                <RowText title={lineFor(open).label} />
                <Amount value={whole(open.total)} currency={main} tone="muted" />
                <Chevron />
              </PressRow>
            </Group>
          )
        ) : (
          <Kept kept={data.kept} income={data.income} expense={data.expense} ledger={ledger} />
        )}
      </View>
    </TabPage>
  );
}

/** The month's income as one bar: what was spent of it, and what is left in green. */
function Kept({
  kept,
  income,
  expense,
  ledger,
}: Record<"kept" | "income" | "expense", Money> & Pick<ScreenProps, "ledger">) {
  const theme = useTheme();
  const locale = useLocale();
  const text = useMoneyText(ledger);
  const short = kept.units < 0;
  const most = Math.max(income.units, expense.units, 1);
  const within = Math.min(income.units, expense.units) / most;
  const legend = (label: string, value: Money) => (
    <AppText size="label" tone="muted" figures fit style={{ flexShrink: 1 }}>
      {`${label} ${text(whole(value))}`}
    </AppText>
  );
  const share = ratio(kept, income);
  if (income.units === 0 && expense.units === 0) {
    return null;
  }
  return (
    <ChartCard>
      <View
        style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}
      >
        <AppText size="title" weight="semibold">
          {m.analytics_kept()}
        </AppText>
        <AppText
          size="title"
          weight="semibold"
          figures
          fit
          tone={short ? "negative" : "income"}
          style={{ maxWidth: "70%" }}
        >
          {`${text(whole(kept))}${share === null ? "" : ` · ${formatPercent(share, locale)}`}`}
        </AppText>
      </View>
      <View style={{ flexDirection: "row", height: 22, gap: 3 }}>
        {within > 0 && (
          <View style={{ flex: within, borderRadius: 7, backgroundColor: theme.muted }} />
        )}
        {within < 1 && (
          <View
            style={{
              flex: 1 - within,
              borderRadius: 7,
              backgroundColor: short ? theme.negative : theme.income,
            }}
          />
        )}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
        {legend(m.overview_expenses(), expense)}
        {legend(m.overview_income(), income)}
      </View>
    </ChartCard>
  );
}
