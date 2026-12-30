import { useRouter } from "expo-router";
import { View } from "react-native";

import { leftOfPlan, usedShare } from "@aqmoney/core/budget/budget.ts";
import type { BudgetGroup, BudgetLine } from "@aqmoney/core/budget/budget.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { ratio } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { isLimited } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";

import { Amount, useMoneyText, whole } from "./amount.tsx";
import { CategoryIcon, ICON, ICON_GAP } from "./category-icon.tsx";
import { Icon } from "./icon.tsx";
import type { IconName } from "./icon.tsx";
import { GUTTER, PressRow } from "./row.tsx";
import { AppText } from "./text.tsx";

type Line = Pick<BudgetLine, "plan" | "actual" | "inPlan"> &
  Partial<Pick<BudgetLine, "ahead" | "locked">>;

/** What a row needs to know about the side of the month it is on. */
export interface BudgetSide {
  readonly kind: BreakdownKind;
  readonly month: Month;
  readonly ledger: Ledger;
  /** Where today is in the month; undefined for another month. */
  readonly pace: number | undefined;
}

/** How a line stands against its limit. */
export function standing(line: Line, kind: BreakdownKind) {
  // limits on a part of a category say nothing of the whole: each stands on its own row
  const covered = line.plan.units === 0 || line.inPlan.units === line.actual.units;
  const limited = covered && (line.plan.units > 0 || line.locked === true);
  // a limit of 0 is used up by anything at all
  const used = !limited ? null : (usedShare(line) ?? (line.actual.units > 0 ? Infinity : 0));
  return {
    used,
    // more spent than planned is a problem; more earned is not
    over: kind === "expense" && used !== null && used > 1,
    /** What is still to be paid there, as a part of the limit. */
    ahead: line.ahead && line.plan.units > 0 ? (ratio(line.ahead, line.plan) ?? 0) : 0,
  };
}

/**
 * How much of a limit is used, the payments still to come after it in grey, and a tick where today is, until it is
 * full. Over the limit the bar is all that was spent, with a break at the limit and what went over it in red: the only
 * colour a limit takes.
 */
export function LimitBar({
  used,
  ahead,
  pace,
  over,
  height = 3,
}: {
  used: number;
  ahead: number;
  pace: number | undefined;
  over: boolean;
  height?: number;
}) {
  const theme = useTheme();
  const within = over ? 1 / used : Math.min(1, used);
  const part = (from: number, to: number, fill: string) => (
    <View
      style={{
        position: "absolute",
        left: `${from * 100}%`,
        width: `${Math.max(0, to - from) * 100}%`,
        height,
        borderRadius: height / 2,
        backgroundColor: fill,
      }}
    />
  );
  return (
    <View style={{ height: height + 8, justifyContent: "center" }} accessibilityElementsHidden>
      <View style={{ height, borderRadius: height / 2, backgroundColor: theme.raised }}>
        {ahead > 0 && !over && part(0, Math.min(1, used + ahead), theme.faint)}
        {within > 0 && part(0, within, theme.text)}
        {over && part(within === 0 ? 0 : Math.min(within + 0.012, 0.97), 1, theme.negative)}
      </View>
      {pace !== undefined && used < 1 && (
        <View
          style={{
            position: "absolute",
            left: `${pace * 100}%`,
            marginLeft: -1,
            width: 2,
            height: height + 8,
            borderRadius: 1,
            backgroundColor: theme.muted,
          }}
        />
      )}
    </View>
  );
}

/** A name and what it came to; with a limit, the bar, what is left of it and what is still to be paid there. */
function Measured({
  title,
  line,
  side: { kind, ledger, pace },
  nested = false,
}: {
  title: string;
  line: Line;
  side: BudgetSide;
  nested?: boolean;
}) {
  const theme = useTheme();
  const format = useMoneyText(ledger);
  const text = (value: Money) => format(whole(value));
  const { used, over, ahead } = standing(line, kind);
  const { value: left } = leftOfPlan(kind, line);
  const short = !over && used !== null && used + ahead > 1.0001;
  const size = nested ? "sub" : "body";
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
        {nested && <Icon name="branch" size={12} weight="medium" color={theme.faint} />}
        <AppText size={size} numberOfLines={1} style={{ flex: 1 }}>
          {title}
        </AppText>
        <Amount
          value={whole(line.actual)}
          currency={ledger.currencyOf(line.actual.instrument)}
          size={size}
          tone={over ? "negative" : line.actual.units === 0 ? "faint" : "text"}
          style={{ maxWidth: "60%" }}
        />
      </View>
      {used !== null && (
        <>
          <LimitBar used={used} ahead={ahead} pace={pace} over={over} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <AppText
              size="label"
              tone={over ? "negative" : "muted"}
              figures
              fit
              style={{ flexShrink: 1 }}
            >
              {over
                ? m.budget_over_short({ left: text({ ...left, units: Math.abs(left.units) }) })
                : kind === "income"
                  ? m.budget_to_go_short({ left: text(left) })
                  : m.budget_left_short({ left: text(left) })}
            </AppText>
            {line.ahead && line.ahead.units > 0 && (
              <View
                accessible
                accessibilityLabel={`${m.plan_still_in_plans()}: ${text(line.ahead)}`}
                style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}
              >
                <Icon
                  name="calendar"
                  size={11}
                  color={short || over ? theme.negative : theme.muted}
                />
                <AppText size="label" tone={short || over ? "negative" : "muted"} figures fit>
                  {text(line.ahead)}
                </AppText>
              </View>
            )}
            <AppText
              size="label"
              tone="muted"
              figures
              fit
              style={{ flexShrink: 1, marginLeft: "auto" }}
            >
              {m.budget_of_plan({ plan: text(line.plan) })}
            </AppText>
          </View>
        </>
      )}
    </View>
  );
}

/** The icon stands by the name, not by the middle of a row with a bar under it. */
const row = { alignItems: "flex-start", gap: ICON_GAP, paddingVertical: 11 } as const;

/** What the month's total counts outside the categories: repayments, and what has no category. */
export function OutsideRow({
  title,
  icon,
  line,
  side,
  onPress,
}: {
  title: string;
  icon: IconName;
  line: Line;
  side: BudgetSide;
  onPress?: () => void;
}) {
  const theme = useTheme();
  return (
    <PressRow disabled={!onPress} onPress={onPress} style={row}>
      <Icon name={icon} size={ICON} color={theme.text} />
      <Measured title={title} line={line} side={side} />
    </PressRow>
  );
}

/** A line's own name: what is recorded on the category itself stands beside its subcategories as the rest. */
export const lineTitle = (group: BudgetGroup, line: BudgetLine) =>
  line.tag.id === group.tag.id ? m.plan_budget_own({ name: line.tag.title }) : line.tag.title;

/** A subcategory in a list of its own. */
export function SubcategoryRow({
  title,
  line,
  side,
  onPress,
}: {
  title: string;
  line: BudgetLine;
  side: BudgetSide;
  onPress: () => void;
}) {
  return (
    <PressRow onPress={onPress}>
      <Measured title={title} line={line} side={side} />
    </PressRow>
  );
}

/**
 * A category against its limit, and its subcategories under it, each against its own when it has one. Names, bars and
 * amounts share one column, so the list reads straight down. A tap opens the category's drawer: its limit and its transactions.
 */
export function CategoryRow({ group, side }: { group: BudgetGroup; side: BudgetSide }) {
  const router = useRouter();
  const { ledger, month, kind } = side;
  const open = (id: string) =>
    router.push({ pathname: "/spending", params: { category: id, month, kind } });
  // the ones with nothing in them this month are in the category's drawer
  const lines = group.lines.filter((line) => isLimited(line) || line.actual.units !== 0);
  // all of it on the category itself: there is nothing to split
  const split = lines.some((line) => line.tag.id !== group.tag.id) ? lines : [];
  // as the categories: with limits each keeps its place all month, without any the largest is on top, the rest last
  const shown = split.some(isLimited)
    ? split
    : [...split].sort(
        (a, b) =>
          Number(a.tag.id === group.tag.id) - Number(b.tag.id === group.tag.id) ||
          b.actual.units - a.actual.units,
      );
  return (
    <View style={{ paddingBottom: shown.length > 0 ? 8 : 0 }}>
      <PressRow onPress={() => open(group.tag.id)} style={row}>
        <CategoryIcon tag={group.tag} ledger={ledger} />
        <Measured title={group.tag.title} line={group} side={side} />
      </PressRow>
      {shown.map((line) => (
        <PressRow
          key={line.tag.id}
          onPress={() => open(line.tag.id)}
          style={{ minHeight: 40, paddingLeft: GUTTER + ICON + ICON_GAP, paddingVertical: 8 }}
        >
          <Measured nested title={lineTitle(group, line)} line={line} side={side} />
        </PressRow>
      ))}
    </View>
  );
}
