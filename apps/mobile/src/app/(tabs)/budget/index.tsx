import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";

import { useTrajectory } from "@aqmoney/core/budget/use-trajectory.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import {
  formatComparedMonth,
  formatMonth,
  formatShortDate,
} from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { formatChange } from "@aqmoney/core/lib/format-percent.ts";
import { fromUnits, money, subtractMoney, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { unitTick } from "@aqmoney/core/lib/period-label.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, useMoneyText, whole } from "#/components/amount.tsx";
import { CategoryRow, OutsideRow } from "#/components/budget-rows.tsx";
import type { BudgetSide } from "#/components/budget-rows.tsx";
import { LineChart, MonthBars } from "#/components/chart.tsx";
import { Icon } from "#/components/icon.tsx";
import { BUDGET_AHEAD, MonthHeader } from "#/components/month-picker.tsx";
import { GUTTER } from "#/components/row.tsx";
import { TabPage } from "#/components/screen.tsx";
import { Card, CardTitle, COLUMN, Figure, Summary } from "#/components/summary.tsx";
import { AppText } from "#/components/text.tsx";
import type { Tone } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { overspent, scaleTicks } from "#/lib/chart.ts";
import { bySide, useAgenda, useBudget, usePace, useYear } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { showMonth, useList, useMonth } from "#/lib/view.ts";

// The month, planned and looked back on: the year's months over what ZenMoney's own app has as Plans.

export default function BudgetScreen() {
  return (
    <WithLedger>
      {(props) => (
        <>
          <Header ledger={props.ledger} />
          <Budget {...props} />
        </>
      )}
    </WithLedger>
  );
}

/** The month, and the way to the schedule with how many of its payments were missed. */
function Header({ ledger }: Pick<ScreenProps, "ledger">) {
  const router = useRouter();
  // the schedule is narrowed by the list's filters, and this counts what it will show
  const { filters } = useList();
  const missed = useAgenda(ledger, filters)?.missed.length ?? 0;
  return (
    <MonthHeader
      ledger={ledger}
      ahead={BUDGET_AHEAD}
      action={{
        type: "button",
        label: m.nav_schedule(),
        accessibilityLabel:
          missed > 0
            ? `${m.nav_schedule()}, ${m.plan_missed_title()}: ${missed}`
            : m.nav_schedule(),
        icon: { type: "sfSymbol", name: "calendar" },
        badge: missed > 0 ? { value: String(missed) } : undefined,
        onPress: () => router.push("/schedule"),
      }}
    />
  );
}

/**
 * The month among the others, how it goes and what is safe to spend, then income and expenses by category. The side
 * that is open is the one the bars, the figures and the chart speak of.
 */
function Budget(props: ScreenProps) {
  const { ledger, base } = props;
  const { month } = useMonth(ledger);
  const { series, isPast } = useTrajectory({ ledger, base, month });
  const [kind, setKind] = useState<BreakdownKind>("expense");
  const year = useYear(props, month, kind);
  const zero = money(0, ledger.currency);
  return (
    <TabPage>
      {series && (
        <>
          <Months year={year} ledger={ledger} month={month} kind={kind} />
          <Course series={series} year={year} ledger={ledger} kind={kind} isPast={isPast} />
          <Safe figures={series.figures} ledger={ledger} isPast={isPast} />
          {(["income", "expense"] as const).map((each) => (
            <View key={each}>
              <SideHeading
                title={each === "income" ? m.overview_income() : m.overview_expenses()}
                value={
                  each === "income"
                    ? (series.actualPoints.at(-1)?.incomeMoney ?? zero)
                    : series.figures.spent
                }
                tone={each === "income" ? "income" : "text"}
                ledger={ledger}
                open={kind === each}
                onOpen={() => setKind(each)}
              />
              {kind === each && <Side kind={each} {...props} />}
            </View>
          ))}
        </>
      )}
    </TabPage>
  );
}

/** The months side by side, the next one with what is planned for it. A tap opens one. */
function Months({
  year,
  ledger,
  month,
  kind,
}: {
  year: Year;
  ledger: ScreenProps["ledger"];
  month: Month;
  kind: BreakdownKind;
}) {
  const theme = useTheme();
  const locale = useLocale();
  const text = useMoneyText(ledger);
  const { show } = useMonth(ledger);
  return (
    <View
      style={{ minHeight: BARS + 20, marginTop: 12, marginBottom: 8, paddingHorizontal: COLUMN }}
    >
      {year && (
        <MonthBars
          height={BARS}
          selected={month}
          color={kind === "income" ? theme.income : theme.text}
          bars={year.months.map(({ month: each, total, expected }) => ({
            key: each,
            // more can come back in a month than was spent
            amount: Math.max(0, fromUnits(total.units)),
            expected: expected && fromUnits(expected.units),
            // "февр." does not fit under a bar where "май" does: three letters are enough in every language
            tick: unitTick(each, "month", locale).slice(0, 3),
            label: [
              `${formatMonth(each, locale)}: ${text(whole(total))}`,
              ...(expected && expected.units > total.units
                ? [`${m.overview_planned()}: ${text(whole(expected))}`]
                : []),
            ].join(", "),
          }))}
          onPick={(key) => show(monthSchema.parse(key))}
        />
      )}
    </View>
  );
}

function Safe({
  figures,
  ledger,
  isPast,
}: {
  figures: Series["figures"];
  ledger: ScreenProps["ledger"];
  isPast: boolean;
}) {
  return (
    <View style={{ marginTop: 20, marginBottom: 12 }}>
      <Summary title={isPast ? m.analytics_kept() : m.plan_safe()}>
        <Amount
          value={whole(figures.safe)}
          currency={ledger.currencyOf(ledger.currency)}
          size="section"
          tone={figures.safe.units < 0 ? "negative" : "text"}
          style={{ maxWidth: "55%" }}
        />
      </Summary>
    </View>
  );
}

/** One of the two sides: what it came to. Opening one closes the other. */
function SideHeading({
  title,
  value,
  tone,
  ledger,
  open,
  onOpen,
}: {
  title: string;
  value: Money;
  tone: Tone;
  ledger: ScreenProps["ledger"];
  open: boolean;
  onOpen: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={() => {
        if (!open) {
          tick();
          onOpen();
        }
      }}
      style={({ pressed }) => ({
        minHeight: 52,
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        paddingHorizontal: COLUMN,
        opacity: pressed && !open ? 0.6 : 1,
      })}
    >
      <AppText size="section" numberOfLines={1}>
        {title}
      </AppText>
      <Icon
        name={open ? "chevron-up" : "chevron-down"}
        size={12}
        weight="bold"
        color={theme.muted}
      />
      <Amount
        value={whole(value)}
        currency={ledger.currencyOf(ledger.currency)}
        size="section"
        tone={tone}
        style={{ flex: 1, textAlign: "right" }}
      />
    </Pressable>
  );
}

/** One side of the month by category: first what has a limit, then what does not. */
function Side({ kind, ...props }: ScreenProps & { kind: BreakdownKind }) {
  const { ledger } = props;
  const router = useRouter();
  const { month } = useMonth(ledger);
  const pace = usePace(ledger, month);
  const view = useBudget(props, month, kind);
  if (!view) {
    return null;
  }
  const side: BudgetSide = { kind, month, ledger, pace };
  const none = money(0, ledger.currency);
  const { limited, others } = bySide(view);
  const repayments = view.repayments && (
    <OutsideRow
      key="repayments"
      title={m.overview_credit_payments()}
      icon="hand-coins"
      line={view.repayments}
      side={side}
    />
  );
  const planned = (view.repayments?.plan.units ?? 0) > 0;
  const plannedRows = [
    ...limited.map((group) => <CategoryRow key={group.tag.id} group={group} side={side} />),
    planned && repayments,
  ].filter(Boolean);
  const unplannedRows = [
    ...others.map((group) => <CategoryRow key={group.tag.id} group={group} side={side} />),
    !planned && repayments,
    view.uncategorised.units !== 0 && (
      <OutsideRow
        key="uncategorised"
        title={m.tx_filter_menu_uncategorised()}
        icon="receipt"
        line={{ plan: none, inPlan: none, actual: view.uncategorised }}
        side={side}
        onPress={() => {
          showMonth({ uncategorised: true, types: [kind] }, month, ledger);
          router.navigate("/");
        }}
      />
    ),
  ].filter(Boolean);
  const outside = sumMoney(ledger.currency, [
    ...others.map((group) => group.actual),
    view.uncategorised,
    ...(planned || !view.repayments ? [] : [view.repayments.actual]),
  ]);
  return (
    <View style={{ paddingBottom: 12 }}>
      {plannedRows.length > 0 && <Card>{plannedRows}</Card>}
      {unplannedRows.length > 0 && (
        <>
          {plannedRows.length > 0 && (
            <CardTitle
              end={
                <Amount
                  value={whole(outside)}
                  currency={ledger.currencyOf(ledger.currency)}
                  tone="muted"
                  style={{ flexShrink: 1 }}
                />
              }
            >
              {m.budget_unplanned()}
            </CardTitle>
          )}
          <Card>{unplannedRows}</Card>
        </>
      )}
    </View>
  );
}

const BARS = 52;

type Year = ReturnType<typeof useYear>;
type Series = NonNullable<ReturnType<typeof useTrajectory>["series"]>;

/**
 * The month so far and what the plans still hold, over its running totals of spending and income, the plans ahead
 * dotted. The side that is not open is drawn faint; open, spending is red where it runs above income.
 */
function Course({
  series,
  year,
  ledger,
  kind,
  isPast,
}: {
  series: Series;
  year: Year;
  ledger: ScreenProps["ledger"];
  kind: BreakdownKind;
  isPast: boolean;
}) {
  const theme = useTheme();
  const locale = useLocale();
  const [day, setDay] = useState<number | null>(null);
  const { actualPoints, projectedLine, timeline, daysInMonth, todayDay, figures } = series;
  const [start] = timeline;
  const now = actualPoints.at(-1);
  const picked = day === null ? undefined : (timeline.findLast((p) => p.day <= day) ?? timeline[0]);
  const colors = useMemo(() => {
    const dim = (color: string, side: BreakdownKind) => (side === kind ? color : `${color}59`);
    return {
      income: dim(theme.income, "income"),
      spent: dim(theme.text, "expense"),
    };
  }, [theme, kind]);
  const { lines, scale, empty } = useMemo(() => {
    const line = (key: "income" | "spent", points: Series["timeline"], color: string) => ({
      color,
      points: points.map((p) => ({ x: p.day, y: p[key] })),
    });
    const highest = Math.max(0, ...timeline.flatMap((p) => [p.income, p.spent]));
    const ahead = projectedLine.length > 1;
    const income = [
      ...(ahead ? [{ ...line("income", projectedLine, colors.income), dashed: true }] : []),
      line("income", actualPoints, colors.income),
    ];
    const spent = [
      ...(ahead ? [{ ...line("spent", projectedLine, colors.spent), dashed: true }] : []),
      line("spent", actualPoints, colors.spent),
      ...(kind === "expense"
        ? overspent(actualPoints).map((points) => ({ color: theme.negative, points }))
        : []),
    ];
    return {
      empty: highest === 0,
      // the foot of the chart is 0, and says so by itself
      scale: scaleTicks(highest).map((y) => ({
        y,
        label: y === 0 ? "" : formatCompact(y, locale),
      })),
      lines: kind === "income" ? [...spent, ...income] : [...income, ...spent],
    };
  }, [actualPoints, projectedLine, timeline, colors, theme, kind, locale]);

  const point = picked ?? now;
  const zero = money(0, ledger.currency);
  const received = now?.incomeMoney ?? zero;
  const sides = {
    expense: {
      name: m.overview_expenses(),
      tone: "text",
      value: picked?.spentMoney ?? figures.spent,
    },
    income: { name: m.overview_income(), tone: "income", value: picked?.incomeMoney ?? received },
  } as const;
  const shown = sides[kind];
  const other = sides[kind === "expense" ? "income" : "expense"];
  const at = picked ? ` · ${formatShortDate(picked.date, locale)}` : "";
  return (
    <View>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          gap: 16,
          paddingTop: 12,
          paddingHorizontal: COLUMN,
        }}
      >
        <Figure
          label={`${shown.name}${at}`}
          value={shown.value}
          tone={shown.tone}
          ledger={ledger}
        />
        {picked || isPast ? (
          <Figure end label={other.name} value={other.value} tone="muted" ledger={ledger} />
        ) : (
          <Figure
            end
            label={m.plan_still_in_plans()}
            value={kind === "expense" ? figures.planned : subtractMoney(figures.income, received)}
            tone="muted"
            ledger={ledger}
          />
        )}
      </View>
      {/* under the finger the figure is a day's, and this is the month's; its line stays, so the chart does too */}
      <AppText
        size="sub"
        tone="muted"
        fit
        style={{ paddingHorizontal: COLUMN, paddingBottom: 16, opacity: picked ? 0 : 1 }}
      >
        {year?.before && year.change !== null
          ? m.overview_vs({
              change: formatChange(year.change, locale),
              month: formatComparedMonth(year.before, locale),
            })
          : " "}
      </AppText>
      {!empty && (
        <View style={{ paddingHorizontal: GUTTER - 8 }}>
          <LineChart
            height={180}
            domain={[1, daysInMonth]}
            scale={scale}
            stamps={[
              ...(start && (todayDay === undefined || todayDay > 9)
                ? [{ x: 1, label: formatShortDate(start.date, locale) }]
                : []),
              ...(now && todayDay !== undefined && todayDay > 1
                ? [{ x: todayDay, label: formatShortDate(now.date, locale) }]
                : []),
            ]}
            lines={lines}
            ruled={picked !== undefined}
            marks={
              point && [
                { x: point.day, y: point.income, color: colors.income },
                { x: point.day, y: point.spent, color: colors.spent },
              ]
            }
            onPick={setDay}
          />
        </View>
      )}
    </View>
  );
}
