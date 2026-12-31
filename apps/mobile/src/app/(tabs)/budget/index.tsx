import { useMemo, useState } from "react";
import { View } from "react-native";
import { Stack, useRouter } from "expo-router";

import { coverOverspending, finishBudget, hasFinishWork } from "@aqmoney/core/budget/budget.ts";
import type { BudgetView } from "@aqmoney/core/budget/budget.ts";
import { useTrajectory } from "@aqmoney/core/budget/use-trajectory.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import {
  formatComparedMonth,
  formatMonth,
  formatShortDate,
} from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { formatChange, formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { fromUnits, money, ratio, subtractMoney, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { unitTick } from "@aqmoney/core/lib/period-label.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, useMoneyText, whole } from "#/components/amount.tsx";
import { CategoryRow, OutsideRow } from "#/components/budget-rows.tsx";
import type { BudgetSide } from "#/components/budget-rows.tsx";
import { CHART_HEIGHT, LineChart, MonthBars } from "#/components/chart.tsx";
import { GUTTER } from "#/components/row.tsx";
import { tabActions, TabFigures, TabPage } from "#/components/screen.tsx";
import { Subheading } from "#/components/section.tsx";
import { FigureTab, FigureTabs } from "#/components/summary.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { overspent, scaleTicks } from "#/lib/chart.ts";
import { bySide, useAgainst, useBudget, useMonths, usePace } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useCoverBudget, useFinishBudget } from "#/lib/use-budget-actions.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { useMonth, useTapAgain } from "#/lib/view.ts";

// The month, planned and looked back on: what ZenMoney's own app has as Plans, and any other month a tap away.

export default function BudgetScreen() {
  return (
    <TabFigures tab="budget">
      <WithLedger>{(props) => <Budget {...props} />}</WithLedger>
    </TabFigures>
  );
}

/** What the bar has here besides Settings: every way to change the month's plans. */
function Header({
  ledger,
  kind,
  view,
}: Pick<ScreenProps, "ledger"> & { kind: BreakdownKind; view: BudgetView | undefined }) {
  const router = useRouter();
  const { month, now } = useMonth(ledger);
  const cover = useCoverBudget();
  const finish = useFinishBudget();
  const raised = view && kind === "expense" ? coverOverspending(view.groups) : [];
  const finishPlan = view && month <= now ? finishBudget(view, kind) : undefined;
  const canFinish = finishPlan !== undefined && hasFinishWork(finishPlan);
  const limits = (side: BreakdownKind) => () =>
    router.push({ pathname: "/limits", params: { month, kind: side } });
  return (
    <Stack.Screen
      options={{
        unstable_headerRightItems: () =>
          tabActions({
            type: "menu",
            label: m.budget_edit(),
            icon: { type: "sfSymbol", name: "slider.horizontal.3" },
            menu: {
              title: m.budget_edit(),
              items: [
                {
                  type: "action",
                  label: m.budget_edit_limits(),
                  icon: { type: "sfSymbol", name: "arrow.up.right" },
                  onPress: limits("expense"),
                },
                {
                  type: "action",
                  label: m.budget_edit_income(),
                  icon: { type: "sfSymbol", name: "arrow.down.left" },
                  onPress: limits("income"),
                },
                {
                  type: "action",
                  label: m.budget_edit_payment(),
                  icon: { type: "sfSymbol", name: "calendar.badge.plus" },
                  onPress: () => router.push({ pathname: "/plan/[id]", params: { id: "new" } }),
                },
                ...(raised.length > 0
                  ? [
                      {
                        type: "action" as const,
                        label: m.budget_cover(),
                        icon: { type: "sfSymbol" as const, name: "arrow.up.to.line" as const },
                        onPress: () => cover(raised, month, ledger.user.id),
                      },
                    ]
                  : []),
                ...(canFinish
                  ? [
                      {
                        type: "action" as const,
                        label: m.budget_finish(),
                        icon: { type: "sfSymbol" as const, name: "checkmark.circle" as const },
                        onPress: () => finish(finishPlan, { month, kind, user: ledger.user.id }),
                      },
                    ]
                  : []),
              ],
            },
          }),
      }}
    />
  );
}

/**
 * How the month goes, the months to choose from under it, what it leaves, then its two sides, the one that is on by
 * category. That side is also the one the chart and the bars bring forward.
 */
function Budget(props: ScreenProps) {
  const { ledger, base } = props;
  const { month, now, show } = useMonth(ledger);
  const { series } = useTrajectory({ ledger, base, month });
  const [kind, setKind] = useState<BreakdownKind>("expense");
  const view = useBudget(props, month, kind);
  const months = useMonths(props, kind);
  // from a month years back, the tab itself is the way home
  useTapAgain(() => show(now));
  return (
    <>
      <Header ledger={ledger} kind={kind} view={view} />
      <TabPage>
        {series && (
          <>
            <Course series={series} ledger={ledger} kind={kind} />
            <Months months={months} ledger={ledger} month={month} kind={kind} />
            <Left series={series} ledger={ledger} month={month} />
            <Sides {...props} series={series} month={month} kind={kind} onKind={setKind} />
            <Side kind={kind} view={view} ledger={ledger} />
          </>
        )}
      </TabPage>
    </>
  );
}

const receivedIn = (series: Series, { currency }: ScreenProps["ledger"]): Money =>
  series.actualPoints.at(-1)?.incomeMoney ?? money(0, currency);

/** The months side by side, the coming ones with what is planned for them. A tap opens one. */
function Months({
  months,
  ledger,
  month,
  kind,
}: {
  months: ReturnType<typeof useMonths>;
  ledger: ScreenProps["ledger"];
  month: Month;
  kind: BreakdownKind;
}) {
  const theme = useTheme();
  const locale = useLocale();
  const text = useMoneyText(ledger);
  const { show } = useMonth(ledger);
  const bars = useMemo(
    () =>
      months?.map(({ month: each, total, expected }) => ({
        key: each,
        // more can come back in a month than was spent
        amount: Math.max(0, fromUnits(total.units)),
        expected: expected && fromUnits(expected.units),
        // the year stands where it begins. "февр." does not fit under a bar where "май" does: three letters are
        // enough in every language
        tick: each.endsWith("-01") ? each.slice(0, 4) : unitTick(each, "month", locale).slice(0, 3),
        label: [
          `${formatMonth(each, locale)}: ${text(whole(total))}`,
          ...(expected && expected.units > total.units
            ? [`${m.overview_planned()}: ${text(whole(expected))}`]
            : []),
        ].join(", "),
      })),
    [months, locale, text],
  );
  return (
    <View style={{ minHeight: BARS + 36, marginTop: 6 }}>
      {bars && (
        <MonthBars
          height={BARS}
          selected={[month]}
          color={kind === "income" ? theme.income : theme.text}
          bars={bars}
          onPick={(key) => show(monthSchema.parse(key))}
        />
      )}
    </View>
  );
}

const LEFT_LINE = 23;
const LEFT_GAP = 10;

/** What the month has kept, with the part of its income that is, and what it still lets be spent. */
function Left({
  series,
  ledger,
  month,
}: {
  series: Series;
  ledger: ScreenProps["ledger"];
  month: Month;
}) {
  const locale = useLocale();
  const { now } = useMonth(ledger);
  const { figures } = series;
  const received = receivedIn(series, ledger);
  const kept = subtractMoney(received, figures.spent);
  const share = ratio(kept, received);
  return (
    // as tall in a month that is over, so what is under it does not move from month to month
    <View
      style={{
        justifyContent: "flex-end",
        gap: LEFT_GAP,
        minHeight: 2 * LEFT_LINE + LEFT_GAP + 30,
        paddingTop: 16,
        paddingBottom: 14,
        paddingHorizontal: GUTTER + 12,
      }}
    >
      <Leftover
        label={m.analytics_kept()}
        value={kept}
        note={share !== null && share > 0 ? formatPercent(share, locale) : undefined}
        ledger={ledger}
      />
      {/* a month that is over has nothing left to spend */}
      {month >= now && <Leftover label={m.plan_safe()} value={figures.safe} ledger={ledger} />}
    </View>
  );
}

/** Quiet: the figures under it are the page's own. */
function Leftover({
  label,
  value,
  note,
  ledger,
}: Pick<ScreenProps, "ledger"> & {
  label: string;
  value: Money;
  /** Beside its name: what part of the income it is. */
  note?: string | undefined;
}) {
  return (
    <View
      accessible
      style={{ flexDirection: "row", alignItems: "center", gap: 7, minHeight: LEFT_LINE }}
    >
      <AppText tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
        {label}
      </AppText>
      {note !== undefined && (
        <AppText tone="faint" figures numberOfLines={1}>
          {note}
        </AppText>
      )}
      <View style={{ flex: 1, minWidth: "35%", alignItems: "flex-end" }}>
        <Amount
          value={whole(value)}
          currency={ledger.currencyOf(value.instrument)}
          tone={value.units < 0 ? "negative" : "muted"}
        />
      </View>
    </View>
  );
}

/** One side of the month by category: first what has a limit, then what does not. */
function Side({
  kind,
  view,
  ledger,
}: Pick<ScreenProps, "ledger"> & { kind: BreakdownKind; view: BudgetView | undefined }) {
  const router = useRouter();
  const { month, now } = useMonth(ledger);
  const pace = usePace(ledger, month);
  if (!view) {
    return null;
  }
  const canFinish = month <= now;
  const side: BudgetSide = { kind, month, ledger, pace, canFinish };
  const none = money(0, ledger.currency);
  const { limited, others } = bySide(view);
  const repayments = view.repayments && (
    <OutsideRow
      key="repayments"
      title={m.overview_credit_payments()}
      icon="hand-coins"
      line={view.repayments}
      finishPlan={
        canFinish && view.repayments.pending.length > 0
          ? { budgets: [], markers: view.repayments.pending }
          : undefined
      }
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
        onPress={() => router.push({ pathname: "/spending", params: { month, kind } })}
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
      {plannedRows}
      {unplannedRows.length > 0 && (
        <>
          {plannedRows.length > 0 && (
            <Subheading
              end={
                <Amount
                  value={whole(outside)}
                  currency={ledger.currencyOf(ledger.currency)}
                  size="sub"
                  tone="muted"
                  style={{ flexShrink: 1 }}
                />
              }
            >
              {m.budget_unplanned()}
            </Subheading>
          )}
          {unplannedRows}
        </>
      )}
    </View>
  );
}

const BARS = 52;

type Series = NonNullable<ReturnType<typeof useTrajectory>["series"]>;

/**
 * The running totals of both sides, the plans ahead dotted. The side that is not open is drawn faint; open, spending is
 * red where it runs above income.
 */
function Course({
  series,
  kind,
  ledger,
}: Pick<ScreenProps, "ledger"> & { series: Series; kind: BreakdownKind }) {
  const theme = useTheme();
  const locale = useLocale();
  const [day, setDay] = useState<number | null>(null);
  const { actualPoints, projectedLine, timeline, daysInMonth, todayDay } = series;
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
      filled: points === actualPoints && (key === "income") === (kind === "income"),
      points: points.map((p) => ({ x: p.day, y: p[key] })),
    });
    const highest = Math.max(0, ...timeline.flatMap((p) => [p.income, p.spent]));
    const dotted = projectedLine.length > 1;
    const income = [
      ...(dotted ? [{ ...line("income", projectedLine, colors.income), dashed: true }] : []),
      line("income", actualPoints, colors.income),
    ];
    const spent = [
      ...(dotted ? [{ ...line("spent", projectedLine, colors.spent), dashed: true }] : []),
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
  return (
    <View style={{ paddingTop: 8 }}>
      {!empty && (
        <View style={{ paddingHorizontal: GUTTER - 8 }}>
          <LineChart
            height={CHART_HEIGHT}
            domain={[1, daysInMonth]}
            scale={scale}
            // a day under the finger is said in their place
            stamps={
              picked
                ? []
                : [
                    ...(start && (todayDay === undefined || todayDay > 9)
                      ? [{ x: 1, label: formatShortDate(start.date, locale) }]
                      : []),
                    ...(now && todayDay !== undefined && todayDay > 1
                      ? [{ x: todayDay, label: formatShortDate(now.date, locale) }]
                      : []),
                  ]
            }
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
          {picked && <Picked point={picked} ledger={ledger} />}
        </View>
      )}
    </View>
  );
}

/** The day under the finger and what had come and gone by it, over the chart, where the hand does not cover it. */
function Picked({
  point,
  ledger,
}: Pick<ScreenProps, "ledger"> & { point: Series["timeline"][number] }) {
  const locale = useLocale();
  const currency = ledger.currencyOf(ledger.currency);
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        left: GUTTER,
        right: GUTTER,
        flexDirection: "row",
        gap: 14,
      }}
    >
      <AppText size="label" tone="muted" figures style={{ flex: 1 }}>
        {formatShortDate(point.date, locale)}
      </AppText>
      <Amount value={whole(point.incomeMoney)} currency={currency} size="label" tone="income" />
      <Amount value={whole(point.spentMoney)} currency={currency} size="label" weight="semibold" />
    </View>
  );
}

/**
 * What came in and what was spent, each against the month before; of a month yet to come, what is planned. A tap on one
 * opens it by category under them.
 */
function Sides({
  series,
  month,
  kind,
  onKind,
  ...props
}: ScreenProps & {
  series: Series;
  month: Month;
  kind: BreakdownKind;
  onKind: (kind: BreakdownKind) => void;
}) {
  const { ledger } = props;
  const locale = useLocale();
  const ahead = month > useMonth(ledger).now;
  const { figures } = series;
  const against = {
    expense: useAgainst(props, month, "expense"),
    income: useAgainst(props, month, "income"),
  };
  // the line keeps its place when there is nothing to say, so what is under it does too
  const under = (side: BreakdownKind) => {
    const than = against[side];
    if (ahead) {
      return m.overview_planned();
    }
    return than
      ? m.overview_vs({
          change: formatChange(than.change, locale),
          month: formatComparedMonth(than.month, locale),
        })
      : " ";
  };
  const tab = (side: BreakdownKind) => ({
    detail: under(side),
    on: kind === side,
    onPress: () => onKind(side),
    ledger,
  });
  return (
    <View style={{ paddingBottom: 6 }}>
      <FigureTabs label={m.analytics_kind()}>
        <FigureTab
          label={m.overview_income()}
          value={ahead ? figures.income : receivedIn(series, ledger)}
          tone="income"
          {...tab("income")}
        />
        <FigureTab
          label={m.overview_expenses()}
          value={ahead ? figures.planned : figures.spent}
          {...tab("expense")}
        />
      </FigureTabs>
    </View>
  );
}
