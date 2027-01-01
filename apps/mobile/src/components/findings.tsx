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
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { lengthOfDays } from "@aqmoney/core/lib/runway.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { daysBefore, useRunway } from "@aqmoney/core/insights/use-insights.ts";
import type { useInsights } from "@aqmoney/core/insights/use-insights.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { cssColor, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { Amount, useMoneyText, whole } from "./amount.tsx";
import { ICON_GAP } from "./category-icon.tsx";
import { ComparedBars } from "./chart.tsx";
import { CategoryChip, Chip } from "./glyphs.tsx";
import { CARD_RADIUS, Group } from "./group.tsx";
import type { IconName } from "./icon.tsx";
import { Chevron, GUTTER, PressRow, RowText } from "./row.tsx";
import { RunwayBars } from "./runway.tsx";
import { Heading } from "./section.tsx";
import { AppText } from "./text.tsx";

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
 * What there is to say about the money, each subject under its own name: how long it lasts, the categories that moved,
 * side by side, then a row for each of the rest. What is behind one opens over the page.
 */
export function Findings({ insights, ...props }: ScreenProps & { insights: Insights }) {
  const { ledger } = props;
  const locale = useLocale();
  const router = useRouter();
  const today = useToday();
  const text = useMoneyText(ledger);
  const { expense, shifts, regular, frequent, standout } = insights;
  const runway = useRunway(props);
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
            ? m.insight_regular_detail({ share: percent(ratio(usual, runway.median) ?? 0) })
            : null
        }
        value={usual}
        onPress={() => router.push("/regular")}
      />
    ),
  ].filter(Boolean);
  return (
    <>
      {!concealed && runway && (
        <Part title={m.projection_runway()}>
          <Lasting {...runway} ledger={ledger} />
        </Part>
      )}
      {shifts.length > 0 && insights.days.before && (
        <Part
          title={m.block_changes()}
          end={m.insights_vs_before({
            period: daysBefore(insights.days.before, insights.days.from, locale),
          })}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 10, paddingHorizontal: GUTTER }}
          >
            {shifts.slice(0, CARDS).map((shift) => (
              <Moved key={shift.key} shift={shift} days={insights.days} ledger={ledger} />
            ))}
          </ScrollView>
        </Part>
      )}
      {findings.length > 0 && (
        <Part title={m.insights_title()}>
          <Group inset={GUTTER + DISC + ICON_GAP}>{findings}</Group>
        </Part>
      )}
    </>
  );
}

/** One subject of the page under its name. */
function Part({
  title,
  end,
  children,
}: {
  title: string;
  end?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ paddingBottom: 14 }}>
      <Heading
        end={
          end && (
            <AppText size="sub" tone="muted" fit style={{ flexShrink: 1 }}>
              {end}
            </AppText>
          )
        }
      >
        {title}
      </Heading>
      {children}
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

/** How long the money lasts with nothing coming in. A tap opens what a month of it costs. */
function Lasting({
  days,
  living,
  ledger,
}: NonNullable<ReturnType<typeof useRunway>> & { ledger: Ledger }) {
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const today = useToday();
  const text = useMoneyText(ledger);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push("/runway")}
      style={({ pressed }) => ({
        gap: 12,
        marginHorizontal: GUTTER,
        padding: 14,
        borderRadius: CARD_RADIUS,
        borderCurve: "continuous",
        backgroundColor: pressed ? theme.selected : theme.surface,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <AppText size="section" numberOfLines={1} style={{ flex: 1 }}>
          {lengthOfDays(days)}
        </AppText>
        <Chevron />
      </View>
      <RunwayBars days={days} />
      <AppText size="sub" tone="muted" numberOfLines={2}>
        {m.projection_runway_until({
          date: formatShortDate(shiftDate(today, days), locale),
          amount: text(living),
        })}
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
