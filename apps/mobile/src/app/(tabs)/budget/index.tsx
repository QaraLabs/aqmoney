import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";

import { useTrajectory } from "@aqmoney/core/budget/use-trajectory.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { money, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, useMoneyText, whole } from "#/components/amount.tsx";
import { BUDGET_INSET, CategoryRow, OutsideRow } from "#/components/budget-rows.tsx";
import type { BudgetSide } from "#/components/budget-rows.tsx";
import { LineChart } from "#/components/chart.tsx";
import { ChartCard, Group } from "#/components/group.tsx";
import { Icon, Mark } from "#/components/icon.tsx";
import { BUDGET_AHEAD, MonthHeader } from "#/components/month-picker.tsx";
import { PressRow, RowText } from "#/components/row.tsx";
import { TabPage } from "#/components/screen.tsx";
import { AppText } from "#/components/text.tsx";
import type { Tone } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { overspent, scaleTicks } from "#/lib/chart.ts";
import { bySide, useBudget, usePace } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { showMonth, useMonth } from "#/lib/view.ts";

export default function BudgetScreen() {
  return (
    <WithLedger>
      {(props) => (
        <>
          <MonthHeader ledger={props.ledger} ahead={BUDGET_AHEAD} />
          <Budget {...props} />
        </>
      )}
    </WithLedger>
  );
}

/** How the month goes and what is safe to spend of it, then every category against its limit. */
function Budget(props: ScreenProps) {
  const { ledger, base } = props;
  const { month } = useMonth(ledger);
  const { series, isPast } = useTrajectory({ ledger, base, month });
  const text = useMoneyText(ledger);
  const theme = useTheme();
  const main = ledger.currencyOf(ledger.currency);
  const figures = series?.figures;
  return (
    <TabPage>
      <View style={{ gap: 24, paddingTop: 8 }}>
        {series && figures && (
          <View style={{ gap: 12 }}>
            <Course series={series} ledger={ledger} isPast={isPast} />
            {!isPast && (
              <Group>
                <PressRow disabled style={{ minHeight: 60 }}>
                  <Mark
                    name="speedometer"
                    color={figures.safe.units < 0 ? theme.negative : theme.income}
                  />
                  <AppText fit style={{ flex: 1 }}>
                    {m.plan_safe()}
                  </AppText>
                  <View style={{ alignItems: "flex-end", maxWidth: "55%" }}>
                    <Amount
                      value={whole(figures.safe)}
                      currency={main}
                      size="title"
                      weight="semibold"
                      tone={figures.safe.units < 0 ? "negative" : "text"}
                    />
                    {figures.perDay && (
                      <AppText size="label" tone="muted" figures fit>
                        {m.plan_safe_per_day({ amount: text(figures.perDay) })}
                      </AppText>
                    )}
                  </View>
                </PressRow>
              </Group>
            )}
          </View>
        )}
        <Side kind="income" {...props} />
        <Side kind="expense" {...props} />
      </View>
    </TabPage>
  );
}

/** One side of the month by category: first what has a limit, then, in a card of its own, what does not. */
function Side({ kind, ...props }: ScreenProps & { kind: BreakdownKind }) {
  const { ledger } = props;
  const theme = useTheme();
  const router = useRouter();
  const { month } = useMonth(ledger);
  const pace = usePace(ledger, month);
  const [open, setOpen] = useState(kind === "expense");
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
  const unplanned = [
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
  ];
  const plannedRows = [
    ...limited.map((group) => <CategoryRow key={group.tag.id} group={group} side={side} />),
    planned && repayments,
  ].filter(Boolean);
  const outside = sumMoney(ledger.currency, [
    ...others.map((group) => group.actual),
    view.uncategorised,
    ...(planned || !view.repayments ? [] : [view.repayments.actual]),
  ]);
  if (kind === "income") {
    return (
      <Group inset={BUDGET_INSET}>
        <Pressable
          key="head"
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => {
            tick();
            setOpen(!open);
          }}
          style={{
            minHeight: 54,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 16,
          }}
        >
          <RowText title={m.overview_income()} />
          <Figure value={view.actual} of={view.plan} ledger={ledger} tone="income" />
          <Icon
            name={open ? "chevron-up" : "chevron-down"}
            size={12}
            weight="semibold"
            color={theme.faint}
          />
        </Pressable>
        {open && [...plannedRows, ...unplanned]}
      </Group>
    );
  }
  return (
    <View style={{ gap: 24 }}>
      {plannedRows.length > 0 && (
        <Group
          inset={BUDGET_INSET}
          title={m.overview_expenses()}
          end={<Figure value={view.inPlan} of={view.plan} ledger={ledger} />}
        >
          {plannedRows}
        </Group>
      )}
      <Group
        inset={BUDGET_INSET}
        title={m.budget_unplanned()}
        end={<Figure value={outside} ledger={ledger} />}
      >
        {unplanned}
      </Group>
    </View>
  );
}

/** What a section came to, and out of how much. */
function Figure({
  value,
  of,
  ledger,
  tone = "text",
}: {
  value: Money;
  of?: Money;
  ledger: ScreenProps["ledger"];
  tone?: Tone;
}) {
  const text = useMoneyText(ledger);
  const heading = tone === "text";
  return (
    <AppText
      size={heading ? "label" : "body"}
      figures
      fit
      style={{ flexShrink: 1, maxWidth: "65%" }}
    >
      <AppText size={heading ? "label" : "body"} weight="semibold" tone={tone} figures>
        {text(whole(value))}
      </AppText>
      {of && of.units > 0 && (
        <AppText size={heading ? "label" : "sub"} tone="muted" figures>
          {` / ${text(whole(of))}`}
        </AppText>
      )}
    </AppText>
  );
}

type Series = NonNullable<ReturnType<typeof useTrajectory>["series"]>;

/** The month's running totals: income, spending, red where it runs above income, and the plans ahead dotted. */
function Course({
  series,
  ledger,
  isPast,
}: {
  series: Series;
  ledger: ScreenProps["ledger"];
  isPast: boolean;
}) {
  const theme = useTheme();
  const locale = useLocale();
  const main = ledger.currencyOf(ledger.currency);
  const [day, setDay] = useState<number | null>(null);
  const { actualPoints, projectedLine, timeline, daysInMonth, todayDay, figures } = series;
  const [start] = timeline;
  const now = actualPoints.at(-1);
  const picked = day === null ? undefined : (timeline.findLast((p) => p.day <= day) ?? timeline[0]);
  const { lines, scale } = useMemo(() => {
    const line = (key: "income" | "spent", points: Series["timeline"], color: string) => ({
      color,
      points: points.map((p) => ({ x: p.day, y: p[key] })),
    });
    const highest = Math.max(0, ...timeline.flatMap((p) => [p.income, p.spent]));
    return {
      scale: scaleTicks(highest).map((y) => ({ y, label: formatCompact(y, locale) })),
      lines: [
        ...(projectedLine.length > 1
          ? [
              { ...line("income", projectedLine, theme.income), dashed: true },
              { ...line("spent", projectedLine, theme.transfer), dashed: true },
            ]
          : []),
        line("income", actualPoints, theme.income),
        line("spent", actualPoints, theme.text),
        ...overspent(actualPoints).map((points) => ({ color: theme.negative, points })),
      ],
    };
  }, [actualPoints, projectedLine, timeline, theme, locale]);
  const point = picked ?? now;
  const spentColor = (at: typeof point) =>
    at?.planned ? theme.transfer : at && at.spent > at.income ? theme.negative : theme.text;
  const figure = (label: string, value: Money, tone: Tone, color: string, end = false) => (
    <View style={{ flex: 1, alignItems: end ? "flex-end" : "flex-start" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
        <AppText size="label" tone="muted" fit style={{ flexShrink: 1 }}>
          {label}
        </AppText>
      </View>
      <Amount value={whole(value)} currency={main} size="section" tone={tone} />
    </View>
  );
  return (
    <ChartCard>
      <View style={{ flexDirection: "row", gap: 16 }}>
        {picked ? (
          <>
            {figure(
              `${m.overview_expenses()} · ${formatShortDate(picked.date, locale)}`,
              picked.spentMoney,
              "text",
              spentColor(picked),
            )}
            {figure(m.overview_income(), picked.incomeMoney, "text", theme.income, true)}
          </>
        ) : (
          <>
            {figure(
              isPast ? m.overview_expenses() : m.overview_spent_so_far(),
              figures.spent,
              "text",
              spentColor(now),
            )}
            {isPast
              ? figure(m.overview_income(), figures.income, "text", theme.income, true)
              : figure(m.plan_still_in_plans(), figures.planned, "transfer", theme.transfer, true)}
          </>
        )}
      </View>
      <LineChart
        height={176}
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
            { x: point.day, y: point.income, color: theme.income },
            { x: point.day, y: point.spent, color: spentColor(point) },
          ]
        }
        onPick={setDay}
      />
    </ChartCard>
  );
}
