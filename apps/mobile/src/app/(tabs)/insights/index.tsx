import { useSelector } from "@tanstack/react-store";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { lineOf } from "@aqmoney/core/lib/breakdown-items.ts";
import { CREDIT_PAYMENTS_KEY, foldGroups } from "@aqmoney/core/lib/breakdown.ts";
import type { BreakdownGroup, BreakdownKind, MonthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatChange, formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import {
  change,
  fromUnits,
  money,
  ratio,
  subtractMoney,
  sumMoney,
} from "@aqmoney/core/lib/money.ts";
import type { NetWorthDay } from "@aqmoney/core/lib/net-worth.ts";
import { lengthOfDays } from "@aqmoney/core/lib/runway.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, useMoneyText, whole } from "#/components/amount.tsx";
import { CategoryIcon, ICON, ICON_GAP } from "#/components/category-icon.tsx";
import { Donut } from "#/components/chart.tsx";
import { Icon } from "#/components/icon.tsx";
import { GUTTER, PressRow } from "#/components/row.tsx";
import { TabPage } from "#/components/screen.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { Card, CardTitle, SummaryRow } from "#/components/summary.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { PERIODS, Worth, worthOf } from "#/components/worth.tsx";
import { useInsights, useRunway } from "#/lib/data.ts";
import type { Range, ScreenProps } from "#/lib/data.ts";
import { cssColor, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { showOnly } from "#/lib/view.ts";

/** The longer view, where Budget is the month: one period for all of it, chosen under the chart. */
export default function InsightsScreen() {
  const router = useRouter();
  useLocale();
  return (
    <>
      <Stack.Screen options={{ title: m.tab_insights() }} />
      <WithLedger>
        {(props) => (
          <TabPage>
            <Worth {...props} onOpen={() => router.push("/net-worth")}>
              {(days, range) => <Flow {...props} days={days} range={range} />}
            </Worth>
          </TabPage>
        )}
      </WithLedger>
    </>
  );
}

/** The ring's last slice, when there are more categories than it has room for. */
const REST = "rest";
const SLICES = 8;
/** How many categories are named for having changed most. */
const CHANGES = 4;

/** What was kept, where the rest went or all of it came from, and what is different from the period before. */
function Flow({
  days,
  range,
  ...props
}: ScreenProps & { days: ReadonlyArray<NetWorthDay>; range: Range }) {
  const { ledger } = props;
  const theme = useTheme();
  const locale = useLocale();
  const [kind, setKind] = useState<BreakdownKind>("expense");
  const [wanted, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const data = useInsights(props, range, kind);
  if (!data) {
    return null;
  }
  const { shown, kept, income } = data;
  const main = ledger.currencyOf(ledger.currency);
  const lineFor = (group: BreakdownGroup) => lineOf(shown, group, ledger);
  const colorOf = (group: BreakdownGroup) => cssColor(lineFor(group).color, theme);
  // more came back than was spent there: no part of the ring
  const groups = shown.groups.filter((group) => group.total.units > 0);
  const { top, rest } = foldGroups({ ...shown, groups }, SLICES);
  // the choice stays through the periods, also where it has nothing
  const open = top.find((group) => group.key === wanted);
  const picked = open?.key ?? null;
  const share = ratio(kept, income);
  const most = groups[0]?.total;
  const side = { kind, days: data.days, ledger };
  return (
    <>
      <Card style={{ paddingVertical: 0 }}>
        <SummaryRow
          title={m.analytics_kept()}
          detail={
            share !== null &&
            kept.units > 0 &&
            `${m.analytics_kept_rate()}: ${formatPercent(share, locale)}`
          }
        >
          <Amount
            value={whole(kept)}
            currency={main}
            size="section"
            tone={kept.units < 0 ? "negative" : "text"}
            style={{ maxWidth: "55%" }}
          />
        </SummaryRow>
        <Runway days={days} {...props} />
      </Card>
      <View style={{ gap: 24, paddingTop: 28 }}>
        <Segmented
          label={m.analytics_kind()}
          options={[
            { value: "expense", label: m.overview_expenses() },
            { value: "income", label: m.overview_income() },
          ]}
          value={kind}
          onChange={(next) => {
            setPicked(null);
            setAll(false);
            setKind(next);
          }}
          style={{ marginHorizontal: GUTTER }}
        />
        <Donut
          size={256}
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
          picked={picked}
          onPick={(key) => setPicked(key === picked || key === REST ? null : key)}
        >
          <AppText size="sub" tone="muted" numberOfLines={1}>
            {open
              ? lineFor(open).label
              : kind === "expense"
                ? m.overview_expenses()
                : m.overview_income()}
          </AppText>
          <Amount
            value={whole((open ?? shown).total)}
            currency={main}
            weight="semibold"
            style={{ fontSize: 28, lineHeight: 34 }}
          />
          <AppText size="label" tone="muted" center numberOfLines={2}>
            {open?.share ? formatPercent(open.share, locale) : PERIODS[range].long()}
          </AppText>
        </Donut>
      </View>
      {most && (
        <Card style={{ marginTop: 24 }}>
          {(all ? groups : top).map((group) => (
            <Line
              key={group.key}
              group={group}
              name={lineFor(group).label}
              color={colorOf(group)}
              part={ratio(group.total, most) ?? 0}
              dimmed={picked !== null && group.key !== picked}
              {...side}
            />
          ))}
          {rest && !all && (
            <PressRow
              onPress={() => setAll(true)}
              style={{ paddingLeft: GUTTER + ICON + ICON_GAP }}
            >
              <AppText tone="muted">{m.overview_more_rows({ count: rest.groups.length })}</AppText>
            </PressRow>
          )}
        </Card>
      )}
      {data.compared && <Changes shown={shown} {...side} />}
    </>
  );
}

interface LineProps {
  days: { readonly from: string; readonly to: string };
  kind: BreakdownKind;
  ledger: Ledger;
}

/** The transactions behind a line, in the list on Home. Repayments have no filter of their own. */
function useOpenLine({ days, kind }: LineProps) {
  const router = useRouter();
  return (key: string, tag: Tag | null | undefined) =>
    tag || key === ""
      ? () => {
          showOnly(tag ? { categories: [tag.id] } : { uncategorised: true, types: [kind] }, days);
          router.navigate("/");
        }
      : undefined;
}

function LineIcon({
  of,
  tag,
  ledger,
  color,
}: {
  of: string;
  tag: Tag | null | undefined;
  ledger: Ledger;
  color: string;
}) {
  return tag ? (
    <CategoryIcon tag={tag} ledger={ledger} color={color} />
  ) : (
    <Icon name={of === CREDIT_PAYMENTS_KEY ? "hand-coins" : "receipt"} size={ICON} color={color} />
  );
}

/** A category: what it came to, a bar as long as its part of the largest one, and its share of the whole. */
function Line({
  group,
  name,
  color,
  part,
  dimmed,
  ...props
}: LineProps & {
  group: BreakdownGroup;
  name: string;
  color: string;
  part: number;
  dimmed: boolean;
}) {
  const { ledger } = props;
  const locale = useLocale();
  const open = useOpenLine(props)(group.key, group.tag);
  return (
    <PressRow
      disabled={!open}
      onPress={open}
      style={{
        // the icon stands by the name, not by the middle of a row with a bar under it
        alignItems: "flex-start",
        gap: ICON_GAP,
        paddingVertical: 10,
        opacity: dimmed ? 0.35 : 1,
      }}
    >
      <LineIcon of={group.key} tag={group.tag} ledger={ledger} color={color} />
      <View style={{ flex: 1, gap: 5 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10 }}>
          <AppText numberOfLines={1} style={{ flex: 1 }}>
            {name}
          </AppText>
          <Amount
            value={whole(group.total)}
            currency={ledger.currencyOf(group.total.instrument)}
            style={{ maxWidth: "60%" }}
          />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1 }} accessibilityElementsHidden>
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
          <AppText size="label" tone="muted" figures>
            {group.share === null ? "" : formatPercent(group.share, locale)}
          </AppText>
        </View>
      </View>
    </PressRow>
  );
}

/** The few categories that moved most since the period before, gone ones too. */
function Changes({ shown, ...props }: LineProps & { shown: MonthBreakdown }) {
  const { ledger } = props;
  const theme = useTheme();
  const locale = useLocale();
  const openLine = useOpenLine(props);
  const zero = money(0, ledger.currency);
  const now = new Map(shown.groups.map((group) => [group.key, group.total]));
  const changes = [...new Set([...now.keys(), ...shown.previousByKey.keys()])]
    .flatMap((key) => {
      const value = now.get(key) ?? zero;
      const previous = shown.previousByKey.get(key) ?? zero;
      const delta = whole(subtractMoney(value, previous));
      return delta.units === 0 ? [] : [{ key, delta, by: change(value, previous) }];
    })
    .sort((a, b) => Math.abs(b.delta.units) - Math.abs(a.delta.units))
    .slice(0, CHANGES);
  if (changes.length === 0) {
    return null;
  }
  return (
    <>
      <CardTitle>{m.savings_what_changed()}</CardTitle>
      <Card>
        {changes.map(({ key, delta, by }) => {
          const tag = ledger.tagsById.get(key);
          const open = openLine(key, tag);
          return (
            <PressRow key={key} disabled={!open} onPress={open} style={{ gap: ICON_GAP }}>
              <LineIcon of={key} tag={tag} ledger={ledger} color={theme.text} />
              <AppText numberOfLines={1} style={{ flex: 1 }}>
                {tag?.title ??
                  (key === CREDIT_PAYMENTS_KEY ? m.overview_credit_payments() : m.tx_no_category())}
              </AppText>
              <View style={{ alignItems: "flex-end", maxWidth: "55%" }}>
                <Amount value={delta} currency={ledger.currencyOf(delta.instrument)} signed />
                {by !== null && (
                  <AppText size="label" tone="muted" figures>
                    {formatChange(by, locale)}
                  </AppText>
                )}
              </View>
            </PressRow>
          );
        })}
      </Card>
    </>
  );
}

/** How long the accounts and savings would last with nothing coming in. */
function Runway({ days, ...props }: ScreenProps & { days: ReadonlyArray<NetWorthDay> }) {
  const { ledger } = props;
  const locale = useLocale();
  const text = useMoneyText(ledger);
  const hidden = useSelector(
    hiddenGroups.atom,
    (groups) => groups.includes("accounts") || groups.includes("savings"),
  );
  const last = days.at(-1);
  const held = sumMoney(
    ledger.currency,
    last ? [worthOf(last, "accounts"), worthOf(last, "savings")] : [],
  );
  const runway = useRunway(props, held);
  return (
    runway &&
    !hidden && (
      <SummaryRow
        title={m.projection_runway()}
        detail={m.projection_runway_until({
          date: formatShortDate(runway.until, locale),
          amount: text(runway.living),
        })}
      >
        <AppText size="section" style={{ maxWidth: "45%", textAlign: "right" }}>
          {lengthOfDays(runway.days)}
        </AppText>
      </SummaryRow>
    )
  );
}
