import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { useEventExclusion, useHasEvents } from "@aqmoney/core/events/use-events.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { lineOf } from "@aqmoney/core/lib/breakdown-items.ts";
import { CREDIT_PAYMENTS_KEY, foldGroups } from "@aqmoney/core/lib/breakdown.ts";
import type { BreakdownGroup, BreakdownKind, MonthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import { formatChange, formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { fromUnits, ratio } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, whole } from "#/components/amount.tsx";
import { CategoryIcon, ICON, ICON_GAP } from "#/components/category-icon.tsx";
import { Donut } from "#/components/chart.tsx";
import { Button } from "#/components/button.tsx";
import { Findings } from "#/components/findings.tsx";
import { Icon } from "#/components/icon.tsx";
import { LabScreens } from "#/components/labs.tsx";
import { GUTTER, PressRow } from "#/components/row.tsx";
import { TabFigures, TabPage } from "#/components/screen.tsx";
import { Heading } from "#/components/section.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { Worth, WorthGroups } from "#/components/worth.tsx";
import { useInsights } from "@aqmoney/core/insights/use-insights.ts";
import type { Period, Range } from "@aqmoney/core/insights/use-insights.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { cssColor, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** The longer view, where Budget is the month: one period for all of it, chosen under the chart. */
export default function InsightsScreen() {
  useLocale();
  return (
    <TabFigures tab="insights">
      <WithLedger>
        {(props) => (
          <TabPage>
            <Insights {...props} />
          </TabPage>
        )}
      </WithLedger>
    </TabFigures>
  );
}

/** What there is, what is worth noticing, and where the money went and came from. */
function Insights(props: ScreenProps) {
  const { ledger } = props;
  // long enough for a habit to show, and short enough that a change in one is news
  const [range, setRange] = useState<Range>("quarter");
  const [kind, setKind] = useState<BreakdownKind>("expense");
  const [withoutEvents, setWithoutEvents] = useState(false);
  const hasEvents = useHasEvents();
  const excluded = useEventExclusion(ledger, withoutEvents);
  const insights = useInsights(props, range, excluded);
  return (
    <Worth {...props} range={range} onRange={setRange}>
      {(days) => (
        <>
          <WorthGroups days={days} ledger={ledger} />
          {insights && (
            <>
              <Findings {...props} insights={insights} />
              <Heading>{m.analytics_by_category()}</Heading>
              <Segmented
                label={m.analytics_kind()}
                options={[
                  { value: "expense", label: m.overview_expenses() },
                  { value: "income", label: m.overview_income() },
                ]}
                value={kind}
                onChange={setKind}
                style={{ marginBottom: 12, marginHorizontal: GUTTER }}
              />
              {hasEvents && (
                <View style={{ flexDirection: "row", paddingHorizontal: GUTTER }}>
                  <Button
                    small
                    variant="secondary"
                    accessibilityState={{ selected: withoutEvents }}
                    onPress={() => setWithoutEvents(!withoutEvents)}
                  >
                    {withoutEvents ? m.event_show() : m.event_hide()}
                  </Button>
                </View>
              )}
              <Side
                key={kind}
                shown={insights[kind]}
                days={insights.days}
                withoutEvents={excluded !== undefined}
                ledger={ledger}
              />
            </>
          )}
          <LabScreens />
        </>
      )}
    </Worth>
  );
}

/** As many slices as a ring can hold apart, and as many rows before the rest are asked for. */
const SHOWN = 8;
const REST = "rest";

/** One side by category as a ring and its list, the largest on top. A tap on a slice finds its row. */
function Side({
  shown,
  days,
  withoutEvents,
  ledger,
}: {
  shown: MonthBreakdown;
  days: Period;
  withoutEvents: boolean;
  ledger: Ledger;
}) {
  const [all, setAll] = useState(false);
  const [wanted, setPicked] = useState<string | null>(null);
  const theme = useTheme();
  const locale = useLocale();
  // more came back than was spent there: no part of the whole
  const groups = shown.groups.filter((group) => group.total.units > 0);
  const { top, rest } = foldGroups({ ...shown, groups }, SHOWN);
  const colorOf = (group: BreakdownGroup) => cssColor(lineOf(shown, group, ledger).color, theme);
  // the choice stays through the periods, also where it has nothing
  const picked = top.find((group) => group.key === wanted);
  const name = shown.kind === "expense" ? m.overview_expenses() : m.overview_income();
  return (
    <>
      <View style={{ paddingTop: 8, paddingBottom: 14 }}>
        <Donut
          size={232}
          slices={[
            ...top.map((group) => ({
              key: group.key,
              amount: fromUnits(group.total.units),
              color: colorOf(group),
            })),
            ...(rest
              ? [{ key: REST, amount: fromUnits(rest.total.units), color: theme.faint }]
              : []),
          ]}
          picked={picked?.key ?? null}
          onPick={(key) => setPicked(key === picked?.key || key === REST ? null : key)}
        >
          <AppText size="sub" tone="muted" numberOfLines={1}>
            {picked ? lineOf(shown, picked, ledger).label : name}
          </AppText>
          <Amount
            value={whole((picked ?? shown).total)}
            currency={ledger.currencyOf(ledger.currency)}
            weight="semibold"
            style={{ fontSize: 26, lineHeight: 32 }}
          />
          {picked && picked.share !== null && (
            <AppText size="label" tone="muted" figures>
              {formatPercent(picked.share, locale)}
            </AppText>
          )}
        </Donut>
      </View>
      {(all ? groups : top).map((group) => (
        <Line
          key={group.key}
          group={group}
          name={lineOf(shown, group, ledger).label}
          color={colorOf(group)}
          dimmed={picked !== undefined && group.key !== picked.key}
          part={(groups[0] && ratio(group.total, groups[0].total)) ?? 0}
          kind={shown.kind}
          days={days}
          withoutEvents={withoutEvents}
          ledger={ledger}
        />
      ))}
      {rest && !all && (
        <PressRow onPress={() => setAll(true)} style={{ paddingLeft: GUTTER + ICON + ICON_GAP }}>
          <AppText tone="muted">{m.overview_more_rows({ count: rest.groups.length })}</AppText>
        </PressRow>
      )}
    </>
  );
}

/** A category: what it came to, a bar as long as its part of the largest one, its share and how it changed. */
function Line({
  group,
  name,
  color,
  dimmed,
  part,
  kind,
  days,
  withoutEvents,
  ledger,
}: {
  group: BreakdownGroup;
  name: string;
  color: string;
  /** Another one is picked on the ring. */
  dimmed: boolean;
  part: number;
  kind: BreakdownKind;
  days: Period;
  withoutEvents: boolean;
  ledger: Ledger;
}) {
  const locale = useLocale();
  const router = useRouter();
  const { tag, key } = group;
  // repayments have no filter of their own
  const opens = tag !== null || key === "";
  return (
    <PressRow
      disabled={!opens}
      onPress={() =>
        router.push({
          pathname: "/spending",
          params: {
            ...(tag && { category: tag.id }),
            kind,
            ...days,
            ...(withoutEvents && { withoutEvents: "true" }),
          },
        })
      }
      // the icon stands by the name, not by the middle of a row with a bar under it
      style={{
        alignItems: "flex-start",
        gap: ICON_GAP,
        paddingVertical: 11,
        opacity: dimmed ? 0.35 : 1,
      }}
    >
      {tag ? (
        <CategoryIcon tag={tag} ledger={ledger} color={color} />
      ) : (
        <Icon
          name={key === CREDIT_PAYMENTS_KEY ? "hand-coins" : "receipt"}
          size={ICON}
          color={color}
        />
      )}
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <AppText numberOfLines={1} style={{ flex: 1 }}>
            {name}
          </AppText>
          <Amount
            value={whole(group.total)}
            currency={ledger.currencyOf(group.total.instrument)}
            style={{ maxWidth: "60%" }}
          />
        </View>
        <View style={{ height: 11, justifyContent: "center" }} accessibilityElementsHidden>
          <View
            style={{
              width: `${part * 100}%`,
              minWidth: 3,
              height: 3,
              borderRadius: 1.5,
              backgroundColor: color,
            }}
          />
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
          <AppText size="label" tone="muted" figures>
            {group.share === null ? "" : formatPercent(group.share, locale)}
          </AppText>
          {group.change !== null && (
            <AppText size="label" tone="muted" figures>
              {formatChange(group.change, locale)}
            </AppText>
          )}
        </View>
      </View>
    </PressRow>
  );
}
