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
import { CategoryChip, Chip } from "./glyphs.tsx";
import { Icon } from "./icon.tsx";
import type { IconName } from "./icon.tsx";
import { GUTTER, PressRow } from "./row.tsx";
import { AppText } from "./text.tsx";

const CHIP = 38;
/** Where a category's text starts, and the hairline under it. */
export const BUDGET_INSET = GUTTER + CHIP + 14;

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
 * How much of a limit is used in green, the payments still to come after it in blue, and a tick where today is. Over the
 * limit the bar is all that was spent, with a break at the limit and what went over it in red.
 */
export function LimitBar({
  used,
  ahead,
  pace,
  over,
  height = 6,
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
        {ahead > 0 && !over && part(0, Math.min(1, used + ahead), theme.transfer)}
        {within > 0 && part(0, within, theme.income)}
        {over && part(within === 0 ? 0 : Math.min(within + 0.012, 0.97), 1, theme.negative)}
      </View>
      {pace !== undefined && !over && (
        <View
          style={{
            position: "absolute",
            left: `${pace * 100}%`,
            marginLeft: -1.5,
            width: 3,
            height: height + 8,
            borderRadius: 1.5,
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
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <AppText
          size={nested ? "sub" : "body"}
          tone={nested ? "muted" : "text"}
          numberOfLines={1}
          style={{ flexShrink: 1 }}
        >
          {title}
        </AppText>
        <Amount
          value={whole(line.actual)}
          currency={ledger.currencyOf(line.actual.instrument)}
          size={nested ? "sub" : "body"}
          tone={over ? "negative" : line.actual.units === 0 ? "faint" : "text"}
          style={{ maxWidth: "60%" }}
        />
      </View>
      {used !== null && (
        <>
          <LimitBar used={used} ahead={ahead} pace={pace} over={over} height={nested ? 4 : 6} />
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
            {line.ahead && line.ahead.units > 0 ? (
              <View
                accessible
                accessibilityLabel={`${m.plan_still_in_plans()}: ${text(line.ahead)}`}
                style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1 }}
              >
                <Icon
                  name="calendar"
                  size={11}
                  color={short || over ? theme.negative : theme.transfer}
                />
                <AppText size="caption" tone={short || over ? "negative" : "transfer"} figures fit>
                  {text(line.ahead)}
                </AppText>
              </View>
            ) : (
              <View />
            )}
            <AppText size="caption" tone="muted" fit style={{ flexShrink: 1 }}>
              {over
                ? m.budget_total_over({
                    left: text({ ...left, units: Math.abs(left.units) }),
                    plan: text(line.plan),
                  })
                : kind === "income"
                  ? m.budget_total_to_go({ left: text(left), plan: text(line.plan) })
                  : m.budget_total_left({ left: text(left), plan: text(line.plan) })}
            </AppText>
          </View>
        </>
      )}
    </View>
  );
}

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
    <PressRow disabled={!onPress} onPress={onPress}>
      <Chip size={CHIP} color={theme.selected} ink={theme.text} icon={icon} />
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
 * A category against its limit, and its subcategories under it, as each may have its own. A tap opens the category:
 * its limit and its transactions.
 */
export function CategoryRow({ group, side }: { group: BudgetGroup; side: BudgetSide }) {
  const router = useRouter();
  const { ledger, month, kind } = side;
  const open = (id: string) =>
    router.push({ pathname: "/category/[id]", params: { id, month, kind } });
  // the ones with nothing in them this month are on the category's own page
  const lines = group.lines.filter((line) => isLimited(line) || line.actual.units !== 0);
  const [only] = lines;
  const shown = lines.length === 1 && only?.tag.id === group.tag.id ? [] : lines;
  return (
    <View style={{ paddingBottom: shown.length > 0 ? 6 : 0 }}>
      <PressRow onPress={() => open(group.tag.id)}>
        <CategoryChip tag={group.tag} ledger={ledger} size={CHIP} />
        <Measured title={group.tag.title} line={group} side={side} />
      </PressRow>
      {shown.map((line) => (
        <PressRow
          key={line.tag.id}
          onPress={() => open(line.tag.id)}
          style={{ paddingLeft: BUDGET_INSET, paddingVertical: 6 }}
        >
          <Measured nested title={lineTitle(group, line)} line={line} side={side} />
        </PressRow>
      ))}
    </View>
  );
}
