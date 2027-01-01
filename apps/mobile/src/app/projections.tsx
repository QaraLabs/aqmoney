import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Switch, View } from "react-native";

import {
  formatDate,
  formatDay,
  formatMonth,
  formatShortDate,
} from "@aqmoney/core/lib/format-date.ts";
import { formatMonthInText } from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { fromUnits, subtractMoney } from "@aqmoney/core/lib/money.ts";
import { monthOf } from "@aqmoney/core/lib/month.ts";
import { dayNumber, shiftDate } from "@aqmoney/core/lib/rates.ts";
import { daysOfLiving, lengthOfDays, lengthText } from "@aqmoney/core/lib/runway.ts";
import {
  DEFAULT_SPAN,
  loanRepaid,
  planWhen,
  savePlans,
  SPANS,
  useProjection,
} from "@aqmoney/core/projections/use-projection.ts";
import type { Projection, Span } from "@aqmoney/core/projections/use-projection.ts";
import { about } from "@aqmoney/core/projections/projection.ts";
import type { Plan } from "@aqmoney/core/projections/projection.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, useMoneyText, whole } from "#/components/amount.tsx";
import { LineChart } from "#/components/chart.tsx";
import { Empty } from "#/components/gone.tsx";
import { Chip } from "#/components/glyphs.tsx";
import { Group } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { GUTTER, PressRow, RowText } from "#/components/row.tsx";
import { StackScreen, TabPage } from "#/components/screen.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { Headline } from "#/components/summary.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { scaleTicks } from "#/lib/chart.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** Where the money goes from here, and what changes it. */
export default function ProjectionsScreen() {
  useLocale();
  return (
    <StackScreen title={m.nav_projections()}>
      <WithLedger>{(props) => <Projections {...props} />}</WithLedger>
    </StackScreen>
  );
}

function Projections(props: ScreenProps) {
  const { ledger } = props;
  const theme = useTheme();
  const locale = useLocale();
  const text = useMoneyText(ledger);
  const [years, setYears] = useState<Span>(DEFAULT_SPAN);
  const found = useProjection(props, years);
  if (found === undefined) {
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator color={theme.muted} />
      </View>
    );
  }
  if (found === null) {
    return (
      <TabPage>
        <Empty
          icon="trending-up"
          title={m.projection_short()}
          description={m.projection_short_about()}
        />
      </TabPage>
    );
  }
  const { hidden, first, last, livingAt, today } = found;
  const living = livingAt(0);
  const [now, then] = [
    daysOfLiving(first.expected, living),
    daysOfLiving(last.expected, livingAt(years * 12)),
  ];
  return (
    <TabPage>
      <Course found={found} ledger={ledger} />
      <Segmented
        label={m.projection_span()}
        options={SPANS.map((span) => ({ value: String(span), label: lengthText(span * 12) }))}
        value={String(years)}
        onChange={(next) => setYears(SPANS.find((span) => String(span) === next) ?? DEFAULT_SPAN)}
        style={{ marginVertical: 12, marginHorizontal: GUTTER }}
      />
      <View style={{ gap: 28, paddingTop: 4 }}>
        <Group note={found.notes.join(" ")}>
          {found.parts.map(({ label, value, signed }) => (
            <Line key={label} label={label}>
              <Amount
                value={whole(value)}
                currency={ledger.currencyOf(value.instrument)}
                tone={hidden || !signed ? "text" : value.units < 0 ? "negative" : "income"}
                signed={signed}
                hidden={hidden}
              />
            </Line>
          ))}
        </Group>
        <WhatIf found={found} ledger={ledger} />
        {living.units > 0 && (
          <Group
            title={m.projection_runway()}
            note={
              hidden
                ? undefined
                : m.projection_runway_until({
                    date: formatDate(shiftDate(today, now), locale),
                    amount: text(living),
                  })
            }
          >
            <Line label={m.projection_runway_today()}>
              <AppText>{hidden ? "••••" : lengthOfDays(now)}</AppText>
            </Line>
            <Line label={m.projection_runway_later({ date: formatDate(last.date, locale) })}>
              <AppText>{hidden ? "••••" : lengthOfDays(then)}</AppText>
            </Line>
          </Group>
        )}
        {found.loans && (
          <Group title={m.projection_loans()} note={m.projection_loans_about()}>
            {found.loans.map(({ label, when }) => (
              <Line key={label} label={label}>
                <AppText>{when}</AppText>
              </Line>
            ))}
          </Group>
        )}
      </View>
    </TabPage>
  );
}

/** A figure with what it is, which wraps where it is long. */
function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View
      accessible
      style={{
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        gap: 16,
        paddingHorizontal: GUTTER,
        paddingVertical: 9,
      }}
    >
      <AppText tone="muted" style={{ flex: 1 }}>
        {label}
      </AppText>
      <View style={{ maxWidth: "55%" }}>{children}</View>
    </View>
  );
}

const HEIGHT = 240;

/**
 * The past year's money, then the expected line with how far off it can be: eight outcomes of ten, and five. Under a
 * finger the figure is the one of that day, or of the month nearest to it.
 */
function Course({ found, ledger }: { found: Projection; ledger: ScreenProps["ledger"] }) {
  const theme = useTheme();
  const locale = useLocale();
  const { past, ahead, last, hidden, out } = found;
  const [at, setAt] = useState<number | null>(null);
  const opens = past.dates.length - 1;
  const { lines, bands, scale, days } = useMemo(() => {
    // from the first day of the past on, so that every day is a whole number
    const start = dayNumber(past.dates[0] ?? last.date);
    const days = ahead.map((month) => dayNumber(month.date) - start);
    const band = (low: "low" | "innerLow", high: "high" | "innerHigh") =>
      ahead.map((month, i) => ({
        x: days[i] ?? 0,
        low: fromUnits(month[low].units),
        high: fromUnits(month[high].units),
      }));
    const bands = [band("low", "high"), band("innerLow", "innerHigh")];
    const was = past.total.map((value, x) => ({ x, y: fromUnits(value.units) }));
    const heights = [
      ...was.map(({ y }) => y),
      ...bands.flatMap((each) => each.flatMap(({ low, high }) => [low, high])),
    ];
    const [lowest, highest] = [Math.min(0, ...heights), Math.max(...heights)];
    return {
      days,
      bands,
      lines: [
        { color: theme.text, points: was, filled: true },
        {
          color: theme.text,
          dashed: true,
          points: ahead.map((month, i) => ({
            x: days[i] ?? 0,
            y: fromUnits(month.expected.units),
          })),
        },
      ],
      scale: [
        { y: lowest, label: "" },
        ...scaleTicks(highest, lowest)
          .filter((y) => y - lowest > (highest - lowest) * 0.12)
          .map((y) => ({ y, label: formatCompact(y, locale) })),
      ],
    };
  }, [past, ahead, last, theme, locale]);
  const end = days.at(-1) ?? opens;
  // the month whose day is the nearest to the finger
  const month =
    at !== null && at > opens
      ? days.reduce(
          (best, day, i) => (Math.abs(day - at) < Math.abs((days[best] ?? 0) - at) ? i : best),
          0,
        )
      : null;
  const expected = ahead[month ?? 0]?.expected ?? last.expected;
  const shown =
    at === null
      ? {
          label: m.projection_expected_on({ date: formatDate(last.date, locale) }),
          value: found.expected,
          change: found.change,
          x: opens,
        }
      : month === null
        ? {
            label: formatDay(past.dates[at] ?? found.today, locale),
            value: past.total[at] ?? found.first.expected,
            change: null,
            x: at,
          }
        : {
            label: formatMonth(monthOf(ahead[month]?.date ?? last.date), locale),
            value: about(expected),
            change: about(subtractMoney(expected, found.first.expected)),
            x: days[month] ?? end,
          };
  const { change } = shown;
  return (
    <>
      <Headline label={shown.label} value={whole(shown.value)} ledger={ledger} hidden={hidden}>
        {out === null || hidden ? (
          <Amount
            value={change ?? found.change}
            currency={ledger.currencyOf(found.change.instrument)}
            size="sub"
            tone={hidden ? "muted" : (change?.units ?? 0) < 0 ? "negative" : "income"}
            signed
            hidden={hidden}
            // of a day gone by there is nothing to say, and the chart under it does not move
            style={{ opacity: change ? 1 : 0 }}
          />
        ) : (
          <AppText size="sub" tone="negative" center>
            {m.projection_out({ month: formatMonthInText(out, locale) })}
          </AppText>
        )}
      </Headline>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={m.projection_chart_label()}
        style={{ height: HEIGHT, marginTop: 14, marginHorizontal: GUTTER - 8 }}
      >
        {!hidden && (
          <LineChart
            height={HEIGHT}
            domain={[0, end]}
            lines={lines}
            bands={bands}
            scale={scale}
            stamps={[
              // beside Today there is room for it only over a short span
              ...(opens > end * 0.3
                ? [{ x: 0, label: formatShortDate(past.dates[0] ?? found.today, locale) }]
                : []),
              { x: opens, label: m.projection_now() },
              { x: end, label: formatMonth(monthOf(last.date), locale) },
            ]}
            marks={[
              {
                x: shown.x,
                y: fromUnits((at === null ? found.first.expected : shown.value).units),
                color: theme.text,
              },
            ]}
            ruled={at !== null}
            onPick={setAt}
          />
        )}
      </View>
    </>
  );
}

/** Where a row's text starts beside its chip. */
const CHIP = 38;

/** What the reader expects or wonders about, each on a switch, so the figures answer with it and without it. */
function WhatIf({ found, ledger }: { found: Projection; ledger: ScreenProps["ledger"] }) {
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const { events, offered, now, hidden } = found;
  const change = (plan: Plan) =>
    savePlans(events.map((each) => (each.id === plan.id ? plan : each)));
  return (
    <Group
      title={m.projection_plans()}
      note={events.length === 0 ? m.projection_plans_about() : undefined}
      inset={GUTTER + CHIP + 14}
    >
      {events.map((plan) => {
        const out = plan.amount.units < 0;
        return (
          <View
            key={plan.id}
            style={{ flexDirection: "row", alignItems: "center", paddingRight: GUTTER }}
          >
            <PressRow
              onPress={() => router.push({ pathname: "/what-if/[id]", params: { id: plan.id } })}
              style={{ flex: 1 }}
            >
              <Chip
                size={CHIP}
                color={out ? theme.selected : theme.income}
                ink={out ? theme.text : theme.surface}
                icon={out ? "arrow-up" : "arrow-down"}
              />
              <RowText
                title={plan.name}
                detail={planWhen(plan, now, locale)}
                lines={0}
                dimmed={!plan.on}
              />
              <Amount
                value={plan.amount}
                currency={ledger.currencyOf(plan.amount.instrument)}
                tone={hidden || out ? "text" : "income"}
                hidden={hidden}
                style={{ maxWidth: "42%" }}
              />
            </PressRow>
            <Switch
              accessibilityLabel={m.projection_plan_count({ name: plan.name })}
              value={plan.on}
              onValueChange={(on) => change({ ...plan, on })}
              trackColor={{ true: theme.income }}
              style={{ alignSelf: "center" }}
            />
          </View>
        );
      })}
      {offered.map(loanRepaid).map((plan) => (
        <AddRow
          key={plan.id}
          title={plan.name}
          detail={planWhen(plan, now, locale)}
          onPress={() => savePlans([...events, plan])}
        />
      ))}
      <AddRow
        title={m.projection_plan_new()}
        onPress={() => router.push({ pathname: "/what-if/[id]", params: { id: "new" } })}
      />
    </Group>
  );
}

function AddRow({
  title,
  detail,
  onPress,
}: {
  title: string;
  detail?: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <PressRow onPress={onPress}>
      <View style={{ width: CHIP, alignItems: "center" }}>
        <Icon name="add" size={18} color={theme.muted} />
      </View>
      <RowText title={title} detail={detail} />
    </PressRow>
  );
}
