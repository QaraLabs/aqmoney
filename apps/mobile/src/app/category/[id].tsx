import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo } from "react";
import { SectionList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { leftOfPlan } from "@aqmoney/core/budget/budget.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { formatDay, formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { subtractMoney, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthRange, monthSchema } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { NO_FILTERS } from "@aqmoney/core/lib/transaction-filters.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, useMoneyText, whole } from "#/components/amount.tsx";
import { LimitBar, lineTitle, SubcategoryRow, standing } from "#/components/budget-rows.tsx";
import type { BudgetSide } from "#/components/budget-rows.tsx";
import { AddButton, DockCorner } from "#/components/dock.tsx";
import { CategoryChip } from "#/components/glyphs.tsx";
import { Gone } from "#/components/gone.tsx";
import { ChartCard, Group, GroupHeading, GroupRow } from "#/components/group.tsx";
import { Chevron, PressRow, RowText } from "#/components/row.tsx";
import { LIST_END, StackScreen } from "#/components/screen.tsx";
import { AppText } from "#/components/text.tsx";
import {
  TransactionContent,
  TransactionRow,
  TRANSACTION_INSET,
} from "#/components/transaction-row.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { isLimited, useAgenda, useBudget, useFeed, usePace } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** One category in one month: its limit, its subcategories' limits, what is still to be paid and what was. */
export default function CategoryScreen() {
  const params = useLocalSearchParams<{ id: string; month: string; kind?: string }>();
  const locale = useLocale();
  const month = monthSchema.safeParse(params.month).data;
  const kind = params.kind === "income" ? "income" : "expense";
  return (
    <StackScreen title={month ? formatMonth(month, locale) : ""}>
      <WithLedger>
        {(props) => {
          const tag = props.ledger.tagsById.get(params.id);
          return tag && month ? (
            <Category {...props} tag={tag} month={month} kind={kind} />
          ) : (
            <Gone />
          );
        }}
      </WithLedger>
    </StackScreen>
  );
}

interface CategoryProps extends ScreenProps {
  tag: Tag;
  month: Month;
  kind: BreakdownKind;
}

function Category(props: CategoryProps) {
  const { ledger, tag, month, kind } = props;
  const locale = useLocale();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { filters, days } = useMemo(() => {
    const { from, to } = monthRange(month, ledger.user.monthStartDay);
    return {
      filters: { ...NO_FILTERS, categories: [tag.id] },
      days: { from, to: shiftDate(to, -1) },
    };
  }, [tag, month, ledger]);
  const feed = useFeed(ledger, { q: "", filters, days });
  const agenda = useAgenda(ledger, filters);
  const ahead = agenda
    ? [...agenda.missed.toReversed(), ...agenda.days.flatMap((day) => day.transactions)].filter(
        (t) => t.date >= days.from && t.date <= days.to,
      )
    : [];
  const sections = [
    ...(ahead.length > 0 ? [{ key: "ahead", title: m.plan_still_in_plans(), data: ahead }] : []),
    ...(feed ?? []).map((day) => ({
      key: day.date,
      title: formatDay(day.date, locale),
      data: [...day.transactions],
    })),
  ];
  return (
    <>
      <SectionList<Transaction, { key: string; title: string }>
        sections={sections}
        keyExtractor={(t) => t.id}
        contentInsetAdjustmentBehavior="automatic"
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + LIST_END }}
        ListHeaderComponent={<Limits {...props} />}
        renderSectionHeader={({ section }) => (
          <View style={{ paddingTop: 20 }}>
            <GroupHeading title={section.title} />
          </View>
        )}
        renderItem={({ item, index, section }) => {
          const place = { first: index === 0, last: index === section.data.length - 1 };
          const marker = agenda?.markers.get(item.id);
          return section.key === "ahead" ? (
            <GroupRow {...place} inset={TRANSACTION_INSET}>
              <PressRow
                onPress={() =>
                  marker &&
                  router.push({
                    pathname: "/transaction/[id]",
                    params: { id: "new", plan: marker.id },
                  })
                }
              >
                <TransactionContent transaction={item} ledger={ledger} dated planned="upcoming" />
              </PressRow>
            </GroupRow>
          ) : (
            <TransactionRow {...place} transaction={item} ledger={ledger} />
          );
        }}
        ListEmptyComponent={
          feed && (
            <AppText tone="muted" center style={{ paddingVertical: 48, paddingHorizontal: 32 }}>
              {m.tx_empty_all_title()}
            </AppText>
          )
        }
      />
      <DockCorner>
        <AddButton category={tag.id} kind={kind} />
      </DockCorner>
    </>
  );
}

function Limits({ tag, month, kind, ...props }: CategoryProps) {
  const { ledger } = props;
  const router = useRouter();
  const format = useMoneyText(ledger);
  const text = (value: Money) => format(whole(value));
  const pace = usePace(ledger, month);
  const view = useBudget(props, month, kind);
  const group = view?.groups.find((each) => each.tag.id === (tag.parent ?? tag.id));
  const line = tag.parent === null ? group : group?.lines.find((each) => each.tag.id === tag.id);
  if (!group || !line) {
    return null;
  }
  const side: BudgetSide = { kind, month, ledger, pace };
  const { used, over, ahead } = standing(line, kind);
  const { value: left } = leftOfPlan(kind, line);
  // with subcategories the category's own limit is one of its lines
  const own = tag.parent === null ? group.lines.find((each) => each.tag.id === tag.id) : line;
  const limit = own ?? line;
  // the subcategories' own limits add to the category's, so it needs only what they do not cover
  const covered =
    tag.parent === null ? group.lines.filter((each) => each !== own && isLimited(each)) : [];
  const uncovered = subtractMoney(
    line.actual,
    sumMoney(
      ledger.currency,
      covered.map((each) => each.actual),
    ),
  );
  const setLimit = () =>
    router.push({
      pathname: "/limit",
      params: { tag: tag.id, month, kind, spent: String(uncovered.units) },
    });
  const lines =
    tag.parent === null ? group.lines.filter((each) => each !== own || each.actual.units > 0) : [];
  return (
    <View style={{ gap: 12, paddingTop: 8 }}>
      <ChartCard>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <CategoryChip tag={tag} ledger={ledger} size={52} />
          <View style={{ flex: 1 }}>
            <AppText tone="muted" numberOfLines={1}>
              {tag.title}
            </AppText>
            <Amount
              value={whole(line.actual)}
              currency={ledger.currencyOf(ledger.currency)}
              size="screen"
              tone={over ? "negative" : "text"}
              style={{ fontSize: 30, lineHeight: 36 }}
            />
          </View>
        </View>
        {used !== null && (
          <View style={{ gap: 2 }}>
            <LimitBar used={used} ahead={ahead} pace={pace} over={over} height={12} />
            <AppText size="sub" tone={over ? "negative" : "muted"} figures fit>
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
        )}
      </ChartCard>
      <Group>
        <PressRow onPress={setLimit} style={{ minHeight: 52 }}>
          <RowText
            title={kind === "expense" ? m.budget_limit() : m.plan_year_plan()}
            detail={covered.length > 0 ? m.plan_budget_own({ name: tag.title }) : null}
          />
          <AppText tone="muted" figures fit style={{ maxWidth: "55%" }}>
            {limit.plan.units > 0 || limit.locked
              ? text(limit.plan)
              : kind === "expense"
                ? m.plan_budget_set_limit()
                : m.plan_budget_set_plan()}
          </AppText>
          <Chevron />
        </PressRow>
      </Group>
      {lines.length > 0 && (
        <Group style={{ paddingTop: 8 }}>
          {lines.map((each) => (
            <SubcategoryRow
              key={each.tag.id}
              title={lineTitle(group, each)}
              line={each}
              side={side}
              // the rest of a category has no page of its own
              onPress={
                each === own
                  ? setLimit
                  : () =>
                      router.push({
                        pathname: "/category/[id]",
                        params: { id: each.tag.id, month, kind },
                      })
              }
            />
          ))}
        </Group>
      )}
    </View>
  );
}
