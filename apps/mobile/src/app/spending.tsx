import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  coverOverspending,
  finishGroup,
  finishLine,
  hasFinishWork,
  leftOfPlan,
} from "@aqmoney/core/budget/budget.ts";
import type { BudgetGroup, BudgetLine } from "@aqmoney/core/budget/budget.ts";
import { useEventExclusion } from "@aqmoney/core/events/use-events.ts";
import { useCurrentMonth } from "@aqmoney/core/hooks/use-today.ts";
import { daysBefore } from "@aqmoney/core/insights/use-insights.ts";
import type { Period } from "@aqmoney/core/insights/use-insights.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { formatDayRange, formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { categoryOf } from "@aqmoney/core/lib/ledger.ts";
import { fromUnits, money, subtractMoney, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthRange, monthSchema } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { unitTick } from "@aqmoney/core/lib/period-label.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { NO_FILTERS } from "@aqmoney/core/lib/transaction-filters.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, useMoneyText, whole } from "#/components/amount.tsx";
import { LimitBar, lineTitle, SubcategoryRow, standing } from "#/components/budget-rows.tsx";
import type { BudgetSide } from "#/components/budget-rows.tsx";
import { Button, RoundButton } from "#/components/button.tsx";
import { MonthBars } from "#/components/chart.tsx";
import { CategoryChip, Chip } from "#/components/glyphs.tsx";
import { Gone } from "#/components/gone.tsx";
import { Chevron, GUTTER, PressRow } from "#/components/row.tsx";
import { Subheading } from "#/components/section.tsx";
import { AppText } from "#/components/text.tsx";
import { DatedContent, TransactionRow } from "#/components/transaction-row.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { isLimited, useAgenda, useBudget, useFeed, usePace, useSpending } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { tap } from "#/lib/haptics.ts";
import { cssColor, useTheme } from "#/lib/theme.ts";
import { useCoverBudget, useFinishBudget } from "#/lib/use-budget-actions.ts";
import { useLocale } from "#/lib/use-locale.ts";

// What is behind a figure, in a drawer over the page the figure is on: nobody is sent to another tab for it. It is
// about a category, a payee, or what has no category; in one month from Budget, in a stretch of days from Insights,
// and in any month tapped on its bars.

export default function SpendingSheet() {
  const params = useLocalSearchParams<{
    category?: string;
    payee?: string;
    kind?: string;
    month?: string;
    from?: string;
    to?: string;
    before?: string;
    /** Opened from a report that leaves the events out. */
    withoutEvents?: string;
  }>();
  const { category, payee, from, to, before } = params;
  const month = monthSchema.safeParse(params.month).data;
  const kind = params.kind === "income" ? "income" : "expense";
  return (
    <WithLedger>
      {(props) => {
        const tag = category ? props.ledger.tagsById.get(category) : undefined;
        const days = from && to ? { from, to, before: before || undefined } : undefined;
        return (month || days) && (tag || !category) ? (
          <Spending
            {...props}
            tag={tag}
            payee={payee}
            month={month}
            days={days}
            kind={kind}
            withoutEvents={params.withoutEvents === "true"}
          />
        ) : (
          <Gone />
        );
      }}
    </WithLedger>
  );
}

interface SpendingProps extends ScreenProps {
  tag: Tag | undefined;
  payee: string | undefined;
  month: Month | undefined;
  days: Period | undefined;
  kind: BreakdownKind;
  withoutEvents: boolean;
}

/** A row of the list: a transaction, with its day unless the row over it is of the same one. */
interface Row {
  readonly transaction: Transaction;
  readonly dated: boolean;
  readonly ahead: boolean;
  /** Stands over the first of its part. */
  readonly heading?: string | undefined;
}

const rowsOf = (transactions: ReadonlyArray<Transaction>, ahead: boolean, heading?: string) =>
  transactions.map((transaction, index): Row => ({
    transaction,
    ahead,
    dated: transaction.date !== transactions[index - 1]?.date,
    heading: index === 0 ? heading : undefined,
  }));

function Spending({ tag, payee, month, days, kind, withoutEvents, ...props }: SpendingProps) {
  const { ledger } = props;
  const excluded = useEventExclusion(ledger, withoutEvents);
  const router = useRouter();
  const locale = useLocale();
  const insets = useSafeAreaInsets();
  const startDay = ledger.user.monthStartDay;
  const [from, to, before] = [days?.from, days?.to, days?.before];
  const period = useMemo((): Period => {
    if (month || !from || !to) {
      const range = monthRange(month ?? monthSchema.parse(from?.slice(0, 7)), startDay);
      return { from: range.from, to: shiftDate(range.to, -1) };
    }
    return { from, to, before };
  }, [month, from, to, before, startDay]);
  const filters = useMemo(
    (): TransactionFilters => ({
      ...NO_FILTERS,
      ...(tag
        ? { categories: [tag.id] }
        : payee
          ? { payees: [payee] }
          : { uncategorised: true, types: [kind] }),
    }),
    [tag, payee, kind],
  );
  const feed = useFeed(ledger, { q: "", filters, days: period }, excluded);
  const agenda = useAgenda(ledger, filters);
  const spending = useSpending(props, filters, period, kind, excluded);
  const ahead = agenda
    ? [...agenda.missed.toReversed(), ...agenda.days.flatMap((day) => day.transactions)].filter(
        (t) => t.date >= period.from && t.date <= period.to,
      )
    : [];
  const recorded = feed?.flatMap((day) => [...day.transactions]);
  const rows = [
    ...rowsOf(ahead, true, m.plan_still_in_plans()),
    ...rowsOf(recorded ?? [], false, m.nav_transactions()),
  ];
  // a payee looks as what is bought there
  const latest = recorded?.[0];
  const look = tag ?? (payee && latest ? categoryOf(latest, ledger.tagsById) : undefined);
  const within = { category: tag?.id, payee };
  return (
    <FlatList
      data={rows}
      keyExtractor={({ transaction }) => transaction.id}
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) }}
      ListHeaderComponent={
        // the sheet measures this, and the bars in it scroll sideways
        <View collapsable={false}>
          <Head
            title={tag?.title ?? payee ?? m.tx_no_category()}
            look={look}
            ledger={ledger}
            month={month}
            period={period}
            onAdd={
              tag &&
              (() =>
                router.push({
                  pathname: "/transaction/[id]",
                  params: { id: "new", category: tag.id, kind },
                }))
            }
          />
          {tag && month ? (
            <MonthOf
              {...props}
              tag={tag}
              month={month}
              kind={kind}
              bars={<Months spending={spending} look={look} ledger={ledger} />}
            />
          ) : (
            <>
              <Total
                value={spending?.total}
                change={spending?.change}
                against={period.before && daysBefore(period.before, period.from, locale)}
                ledger={ledger}
              />
              <Months
                spending={spending}
                look={look}
                ledger={ledger}
                // the days it was opened with are a tap on the open month away
                back={month !== undefined && days !== undefined}
              />
              {tag && days && (
                <Parts parts={spending?.partsOf(tag.id)} days={days} kind={kind} ledger={ledger} />
              )}
            </>
          )}
        </View>
      }
      renderItem={({ item: { transaction, dated, ahead: planned, heading } }) => {
        const content = (
          <DatedContent transaction={transaction} ledger={ledger} within={within} dated={dated} />
        );
        return (
          <>
            {heading && <Subheading>{heading}</Subheading>}
            {planned ? (
              <PressRow
                onPress={() =>
                  router.push({
                    pathname: "/transaction/[id]",
                    params: { id: "new", plan: transaction.id },
                  })
                }
              >
                {content}
              </PressRow>
            ) : (
              <TransactionRow transaction={transaction} ledger={ledger}>
                {content}
              </TransactionRow>
            )}
          </>
        );
      }}
      ListEmptyComponent={
        feed && (
          <AppText tone="muted" center style={{ paddingVertical: 40, paddingHorizontal: 32 }}>
            {m.tx_empty_all_title()}
          </AppText>
        )
      }
    />
  );
}

/** What the drawer is about and when, and the way out. */
function Head({
  title,
  look,
  ledger,
  month,
  period,
  onAdd,
}: {
  title: string;
  look: Tag | undefined;
  ledger: ScreenProps["ledger"];
  month: Month | undefined;
  period: Period;
  onAdd: (() => void) | undefined;
}) {
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: GUTTER,
        paddingTop: 20,
      }}
    >
      {look ? (
        <CategoryChip tag={look} ledger={ledger} label={title} size={44} />
      ) : (
        <Chip size={44} color={theme.selected} ink={theme.text} icon="receipt" />
      )}
      <View style={{ flex: 1 }}>
        <AppText size="section" accessibilityRole="header" numberOfLines={1}>
          {title}
        </AppText>
        <AppText size="sub" tone="muted" numberOfLines={1}>
          {month ? formatMonth(month, locale) : formatDayRange(period.from, period.to, locale)}
        </AppText>
      </View>
      {onAdd && (
        <RoundButton
          name="add"
          label={m.editor_title_new()}
          onPress={() => {
            tap();
            onAdd();
          }}
        />
      )}
      <RoundButton name="close" label={m.close()} onPress={() => router.back()} />
    </View>
  );
}

/** What it came to, and against the days before when there is something to say. */
function Total({
  value,
  change,
  against = "",
  ledger,
  over = false,
  children,
}: {
  value: Money | undefined;
  change?: number | null | undefined;
  /** The days `change` is from. */
  against?: string | undefined;
  ledger: ScreenProps["ledger"];
  over?: boolean;
  /** At the other edge. */
  children?: React.ReactNode;
}) {
  const locale = useLocale();
  return (
    <View style={{ paddingHorizontal: GUTTER, paddingTop: 18 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <Amount
          value={whole(value ?? money(0, ledger.currency))}
          currency={ledger.currencyOf(ledger.currency)}
          tone={over ? "negative" : "text"}
          weight="bold"
          style={{ fontSize: 38, lineHeight: 46, flexShrink: 1 }}
        />
        {children}
      </View>
      {change !== undefined && (
        <AppText size="sub" tone="muted">
          {change === null
            ? m.insight_new({ period: against })
            : (change < 0 ? m.insight_below : m.insight_above)({
                share: formatPercent(Math.abs(change), locale),
                period: against,
              })}
        </AppText>
      )}
    </View>
  );
}

/** A category in one month, where it has a limit, and so may its subcategories. */
function MonthOf({
  tag,
  month,
  kind,
  bars,
  ...props
}: ScreenProps & { tag: Tag; month: Month; kind: BreakdownKind; bars: React.ReactNode }) {
  const { ledger } = props;
  const router = useRouter();
  const cover = useCoverBudget();
  const finish = useFinishBudget();
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const canFinish = month <= now;
  const pace = usePace(ledger, month);
  const view = useBudget(props, month, kind);
  const group = view?.groups.find((each) => each.tag.id === (tag.parent ?? tag.id));
  const line = tag.parent === null ? group : group?.lines.find((each) => each.tag.id === tag.id);
  // with subcategories the category's own limit is one of its lines
  const own = tag.parent === null ? group?.lines.find((each) => each.tag.id === tag.id) : undefined;
  const lines = group && tag.parent === null ? group.lines.filter((each) => each !== own) : [];
  // the subcategories' own limits add to the category's, so it needs only what they do not cover
  const covered = lines.filter(isLimited);
  const actual = line?.actual ?? money(0, ledger.currency);
  const raised =
    kind !== "expense"
      ? []
      : tag.parent === null
        ? group
          ? coverOverspending([group])
          : []
        : line && line.plan.units > 0 && leftOfPlan(kind, line).over
          ? [{ line, amount: line.inPlan }]
          : [];
  const finishPlan =
    !canFinish || !group
      ? undefined
      : tag.parent === null
        ? finishGroup(group, kind)
        : line
          ? finishLine(line, group, kind)
          : undefined;
  const setLimit = () =>
    router.push({
      pathname: "/limit",
      params: {
        tag: tag.id,
        month,
        kind,
        spent: String(
          subtractMoney(
            actual,
            sumMoney(
              ledger.currency,
              covered.map((each) => each.actual),
            ),
          ).units,
        ),
      },
    });
  const side: BudgetSide = { kind, month, ledger, pace, canFinish };
  return (
    <>
      <Limit
        line={line}
        actual={actual}
        side={side}
        onSet={setLimit}
        onCover={raised.length > 0 ? () => cover(raised, month, ledger.user.id) : undefined}
        onFinish={
          finishPlan && hasFinishWork(finishPlan)
            ? () => finish(finishPlan, { month, kind, user: ledger.user.id })
            : undefined
        }
      />
      {bars}
      {group && lines.length > 0 && (
        <View style={{ paddingTop: 10 }}>
          {group.lines
            .filter((each) => each !== own || each.actual.units > 0)
            .map((each) => (
              <SubcategoryRow
                key={each.tag.id}
                title={lineTitle(group, each)}
                line={each}
                group={group}
                side={side}
                // the rest of a category has no drawer of its own
                onPress={
                  each === own
                    ? setLimit
                    : () =>
                        router.push({
                          pathname: "/spending",
                          params: { category: each.tag.id, month, kind },
                        })
                }
              />
            ))}
        </View>
      )}
    </>
  );
}

/** How a month stands against its limit. A tap on the limit changes it. */
function Limit({
  line,
  actual,
  side: { kind, ledger, pace },
  onSet,
  onCover,
  onFinish,
}: {
  line: BudgetLine | BudgetGroup | undefined;
  actual: Money;
  side: BudgetSide;
  onSet: () => void;
  onCover?: (() => void) | undefined;
  onFinish?: (() => void) | undefined;
}) {
  const format = useMoneyText(ledger);
  const text = (value: Money) => format(whole(value));
  const { used, over, ahead } = line ? standing(line, kind) : { used: null, over: false, ahead: 0 };
  const limited = line && used !== null;
  const left = limited && leftOfPlan(kind, line).value;
  return (
    <>
      <Total value={actual} ledger={ledger} over={over}>
        {!limited && (
          <Button small icon="add" variant="secondary" onPress={onSet}>
            {kind === "expense" ? m.budget_limit() : m.plan_year_plan()}
          </Button>
        )}
      </Total>
      {limited && left && (
        <PressRow
          onPress={onSet}
          accessibilityHint={kind === "expense" ? m.budget_limit() : m.plan_year_plan()}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <LimitBar used={used} ahead={ahead} pace={pace} over={over} height={8} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <AppText
                size="sub"
                tone={over ? "negative" : "text"}
                figures
                fit
                style={{ flexShrink: 1, marginRight: "auto" }}
              >
                {over
                  ? m.budget_over_short({ left: text({ ...left, units: Math.abs(left.units) }) })
                  : kind === "income"
                    ? m.budget_to_go_short({ left: text(left) })
                    : m.budget_left_short({ left: text(left) })}
              </AppText>
              <AppText size="sub" tone="muted" figures fit style={{ flexShrink: 1 }}>
                {m.budget_of_plan({ plan: text(line.plan) })}
              </AppText>
              <Chevron />
            </View>
          </View>
        </PressRow>
      )}
      {(onCover || onFinish) && (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
            paddingHorizontal: GUTTER,
            paddingTop: 6,
            paddingBottom: 2,
          }}
        >
          {onCover && (
            <Button small variant="secondary" onPress={onCover}>
              {m.budget_cover_line()}
            </Button>
          )}
          {onFinish && (
            <Button small variant="secondary" onPress={onFinish}>
              {m.budget_finish_line()}
            </Button>
          )}
        </View>
      )}
    </>
  );
}

const BARS = 48;

/**
 * Its own months, in its colour, under a line at the median one: whether this is usual. A tap opens a month; on the
 * open one it goes back to the days the drawer was opened with.
 */
function Months({
  spending,
  look,
  ledger,
  back = false,
}: {
  spending: ReturnType<typeof useSpending>;
  look: Tag | undefined;
  ledger: ScreenProps["ledger"];
  back?: boolean;
}) {
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const format = useMoneyText(ledger);
  const text = (value: Money) => format(whole(value));
  const median = spending?.median;
  return (
    <View collapsable={false} style={{ minHeight: BARS + 36, marginTop: 10 }}>
      {median && (
        <AppText size="label" tone="muted" figures fit style={{ paddingHorizontal: GUTTER }}>
          {m.spending_median({ amount: text(median) })}
        </AppText>
      )}
      {spending && (
        <MonthBars
          height={BARS}
          selected={spending.months.filter((each) => each.open).map((each) => each.month)}
          color={look ? cssColor(categoryColor(look, ledger.tagsById), theme) : theme.text}
          level={median ? fromUnits(median.units) : undefined}
          bars={spending.months.map(({ month, total }) => ({
            key: month,
            // more can come back in a month than was spent
            amount: Math.max(0, fromUnits(total.units)),
            tick: month.endsWith("-01")
              ? month.slice(0, 4)
              : unitTick(month, "month", locale).slice(0, 3),
            label: `${formatMonth(month, locale)}: ${text(total)}`,
          }))}
          onPick={(key) => {
            const open = spending.months.find((each) => each.month === key)?.open;
            router.setParams({ month: back && open ? undefined : key });
          }}
        />
      )}
    </View>
  );
}

/** What of a category's days is in its subcategories; each opens over the same days. */
function Parts({
  parts,
  days,
  kind,
  ledger,
}: {
  parts: ReturnType<NonNullable<ReturnType<typeof useSpending>>["partsOf"]> | undefined;
  days: Period;
  kind: BreakdownKind;
  ledger: ScreenProps["ledger"];
}) {
  const router = useRouter();
  return (
    <View style={{ paddingTop: 6 }}>
      {parts?.map(({ tag, total }) => (
        <PressRow
          key={tag.id}
          onPress={() =>
            router.push({ pathname: "/spending", params: { category: tag.id, kind, ...days } })
          }
        >
          <AppText numberOfLines={1} style={{ flex: 1 }}>
            {tag.title}
          </AppText>
          <Amount
            value={whole(total)}
            currency={ledger.currencyOf(total.instrument)}
            style={{ maxWidth: "50%" }}
          />
          <Chevron />
        </PressRow>
      ))}
    </View>
  );
}
