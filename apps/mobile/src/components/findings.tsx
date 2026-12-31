import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { shiftName, standoutName } from "@aqmoney/core/insights/insights.ts";
import { CREDIT_PAYMENTS_COLOR } from "@aqmoney/core/lib/breakdown-items.ts";
import { CREDIT_PAYMENTS_KEY } from "@aqmoney/core/lib/breakdown.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatChange, formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { ratio, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import type { NetWorthDay } from "@aqmoney/core/lib/net-worth.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { lengthOfDays } from "@aqmoney/core/lib/runway.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { daysBefore, useRunway } from "#/lib/data.ts";
import type { ScreenProps, useInsights } from "#/lib/data.ts";
import { cssColor, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { Amount, useMoneyText, whole } from "./amount.tsx";
import { ICON_GAP } from "./category-icon.tsx";
import { ComparedBars } from "./chart.tsx";
import { CategoryChip, Chip } from "./glyphs.tsx";
import { CARD_RADIUS, Group } from "./group.tsx";
import type { IconName } from "./icon.tsx";
import { GUTTER, PressRow, RowText } from "./row.tsx";
import { Heading } from "./section.tsx";
import { AppText } from "./text.tsx";
import { worthOf } from "./worth.tsx";

type Insights = NonNullable<ReturnType<typeof useInsights>>;

const DISC = 38;

/** What a finding is about, on the same disc it has in a list of transactions; grey for what is no category. */
function Subject({
  tag,
  ledger,
  otherwise = "receipt",
  tone,
}: {
  tag?: Tag | null | undefined;
  ledger: Ledger;
  otherwise?: IconName;
  tone?: "income" | "transfer";
}) {
  const theme = useTheme();
  return tag ? (
    <CategoryChip tag={tag} ledger={ledger} size={DISC} />
  ) : (
    <Chip
      size={DISC}
      color={tone ? theme[tone] : theme.selected}
      ink={tone ? theme.surface : theme.text}
      icon={otherwise}
    />
  );
}

/**
 * What of the period is worth noticing: the categories that moved, side by side, how long the money lasts, then a row for
 * each of the rest. What is behind one opens over the page.
 */
export function Findings({
  insights,
  days,
  ...props
}: ScreenProps & { insights: Insights; days: ReadonlyArray<NetWorthDay> }) {
  const { ledger } = props;
  const locale = useLocale();
  const router = useRouter();
  const today = useToday();
  const text = useMoneyText(ledger);
  const { expense, shifts, regular, frequent, standout } = insights;
  const last = days.at(-1);
  const runway = useRunway(
    props,
    sumMoney(ledger.currency, last ? [worthOf(last, "accounts"), worthOf(last, "savings")] : []),
  );
  const concealed = useSelector(
    hiddenGroups.atom,
    (groups) => groups.includes("accounts") || groups.includes("savings"),
  );
  const percent = (share: number) => formatPercent(share, locale);
  const usual = sumMoney(
    ledger.currency,
    regular.map((each) => each.amount),
  );

  const findings = [
    ...regular
      .filter((each) => each.before !== null)
      .slice(0, 2)
      .map((each) => (
        <Finding
          key={`price:${each.payee}`}
          ledger={ledger}
          icon={<Subject tag={each.tag} ledger={ledger} />}
          title={
            each.before && each.charged.units < each.before.units
              ? m.insight_price_down({ name: each.payee })
              : m.insight_price_up({ name: each.payee })
          }
          detail={each.before && m.insight_price_was({ amount: text(each.before) })}
          value={each.charged}
          exact
          onPress={() =>
            router.push({
              pathname: "/spending",
              // the old price is in there too
              params: {
                payee: each.payee,
                kind: "expense",
                from: shiftDate(today, -365),
                to: today,
              },
            })
          }
        />
      )),
    standout && (
      <Finding
        key="largest"
        ledger={ledger}
        icon={
          <Subject
            tag={standout.tag}
            ledger={ledger}
            otherwise={standout.repayment ? "hand-coins" : "receipt"}
          />
        }
        title={m.insight_largest({ name: standoutName(standout) })}
        detail={m.insight_largest_detail({
          date: formatShortDate(standout.transaction.date, locale),
          share: percent(ratio(standout.value, expense.total) ?? 0),
        })}
        value={standout.value}
        onPress={() =>
          router.push({ pathname: "/transaction/[id]", params: { id: standout.transaction.id } })
        }
      />
    ),
    frequent && (
      <Finding
        key="frequent"
        ledger={ledger}
        icon={<Subject tag={frequent.tag} ledger={ledger} />}
        title={m.insight_frequent({ name: frequent.payee, count: frequent.count })}
        detail={m.insight_frequent_detail({ amount: text(whole(frequent.average)) })}
        value={frequent.total}
        onPress={() =>
          router.push({
            pathname: "/spending",
            params: { payee: frequent.payee, kind: "expense", ...insights.days },
          })
        }
      />
    ),
    regular.length > 1 && (
      <Finding
        key="regular"
        ledger={ledger}
        icon={<Subject ledger={ledger} otherwise="repeat" tone="transfer" />}
        title={m.insight_regular({ count: regular.length })}
        detail={
          runway
            ? m.insight_regular_detail({ share: percent(ratio(usual, runway.living) ?? 0) })
            : null
        }
        value={usual}
        onPress={() => router.push("/regular")}
      />
    ),
  ].filter(Boolean);
  const lasting = !concealed && runway;
  if (findings.length === 0 && shifts.length === 0 && !lasting) {
    return null;
  }
  return (
    <View style={{ gap: 10, paddingBottom: 14 }}>
      <Heading
        end={
          shifts.length > 0 &&
          insights.days.before && (
            <AppText size="sub" tone="muted" fit style={{ flexShrink: 1 }}>
              {m.insights_vs_before({
                period: daysBefore(insights.days.before, insights.days.from, locale),
              })}
            </AppText>
          )
        }
      >
        {m.insights_title()}
      </Heading>
      {shifts.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10, paddingHorizontal: GUTTER }}
        >
          {shifts.slice(0, CARDS).map((shift) => (
            <Moved key={shift.key} shift={shift} days={insights.days} ledger={ledger} />
          ))}
        </ScrollView>
      )}
      {lasting && <Lasting {...lasting} ledger={ledger} />}
      <Group inset={GUTTER + DISC + ICON_GAP}>{findings}</Group>
    </View>
  );
}

const CARDS = 6;
const CARD = 164;

/** A category that moved: by how much, and its weeks or months of the period before and of this one. */
function Moved({
  shift,
  days,
  ledger,
}: {
  shift: Insights["shifts"][number];
  days: Insights["days"];
  ledger: Ledger;
}) {
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const tag = ledger.tagsById.get(shift.key);
  // repayments have no filter of their own
  const repayments = shift.key === CREDIT_PAYMENTS_KEY;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={repayments}
      onPress={() =>
        router.push({
          pathname: "/spending",
          params: { ...(tag && { category: tag.id }), kind: "expense", ...days },
        })
      }
      style={({ pressed }) => ({
        width: CARD,
        padding: 14,
        borderRadius: 24,
        borderCurve: "continuous",
        backgroundColor: pressed ? theme.selected : theme.surface,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Subject tag={tag} ledger={ledger} otherwise={repayments ? "hand-coins" : "receipt"} />
        {shift.change !== null && (
          <AppText size="sub" weight="medium" tone="muted" figures>
            {formatChange(shift.change, locale)}
          </AppText>
        )}
      </View>
      <AppText size="sub" tone="muted" numberOfLines={1} style={{ paddingTop: 10 }}>
        {shiftName(shift.key, ledger.tagsById)}
      </AppText>
      <Amount
        value={whole(shift.delta)}
        currency={ledger.currencyOf(shift.delta.instrument)}
        size="section"
        signed
        style={{ marginBottom: 12 }}
      />
      <ComparedBars
        parts={shift.parts}
        height={44}
        color={
          tag
            ? cssColor(categoryColor(tag, ledger.tagsById), theme)
            : repayments
              ? cssColor(CREDIT_PAYMENTS_COLOR, theme)
              : theme.text
        }
      />
    </Pressable>
  );
}

/** A bar for each month it lasts, and no more than still read as bars. */
const STEPS = { least: 6, most: 24 };

/** How long the money lasts with nothing coming in: what is left at the start of each month, down to the last one. */
function Lasting({
  days,
  until,
  living,
  ledger,
}: NonNullable<ReturnType<typeof useRunway>> & { ledger: Ledger }) {
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const text = useMoneyText(ledger);
  const steps = Math.min(Math.max(Math.round(days / 30), STEPS.least), STEPS.most);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push("/net-worth")}
      style={({ pressed }) => ({
        marginHorizontal: GUTTER,
        padding: 14,
        borderRadius: CARD_RADIUS,
        borderCurve: "continuous",
        backgroundColor: pressed ? theme.selected : theme.surface,
      })}
    >
      <AppText size="sub" tone="muted" numberOfLines={1}>
        {m.projection_runway()}
      </AppText>
      <AppText size="section" numberOfLines={1}>
        {lengthOfDays(days)}
      </AppText>
      <View
        accessibilityElementsHidden
        style={{
          height: 52,
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 4,
          marginVertical: 12,
        }}
      >
        {Array.from({ length: steps }, (_, step) => (
          <View
            key={step}
            style={{
              flex: 1,
              height: `${((steps - step) / steps) * 100}%`,
              borderRadius: 4,
              borderCurve: "continuous",
              backgroundColor: theme.income,
              opacity: 1 - (step / steps) * 0.7,
            }}
          />
        ))}
      </View>
      <AppText size="sub" tone="muted" numberOfLines={2}>
        {m.projection_runway_until({ date: formatShortDate(until, locale), amount: text(living) })}
      </AppText>
    </Pressable>
  );
}

function Finding({
  icon,
  title,
  detail,
  value,
  exact = false,
  ledger,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string | null;
  value?: Money;
  /** With its cents: a price. */
  exact?: boolean;
  ledger: Ledger;
  onPress: () => void;
}) {
  return (
    <PressRow onPress={onPress} style={{ gap: ICON_GAP, paddingVertical: 10 }}>
      {icon}
      <RowText
        title={title}
        below={
          detail && (
            <AppText size="sub" tone="muted" numberOfLines={2}>
              {detail}
            </AppText>
          )
        }
      />
      {value && (
        <Amount
          value={exact ? value : whole(value)}
          currency={ledger.currencyOf(value.instrument)}
          style={{ maxWidth: "42%" }}
        />
      )}
    </PressRow>
  );
}
