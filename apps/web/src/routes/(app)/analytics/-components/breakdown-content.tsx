import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useMemo, useState } from "react";

import { BreakdownBlock } from "#/components/breakdown/breakdown-block.tsx";
import { BREAKDOWN_HEIGHT } from "@aqmoney/core/lib/breakdown-items.ts";
import { comparedName, comparedPhrase } from "#/components/compare-picker.tsx";
import { MonthStrip } from "#/components/charts/month-strip.tsx";
import { PageBlocks } from "#/components/page-blocks.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { RepaymentsMenu } from "#/components/repayments-menu.tsx";
import { Card, CardContent, CardHeader } from "#/components/ui/card.tsx";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { useFirstMonth } from "@aqmoney/core/hooks/use-first-month.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { monthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import { comparisons, sameDays, TYPICAL_MONTHS } from "@aqmoney/core/lib/compare.ts";
import { includeCreditPayments } from "@aqmoney/core/lib/device-preferences.ts";
import { formatChange } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import {
  shiftMonth,
  shiftUnit,
  UNIT_MONTHS,
  unitRange,
  unitStart,
} from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { unitName } from "@aqmoney/core/lib/period-label.ts";
import { rangeDays } from "@aqmoney/core/lib/period.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { BREAKDOWN_CHARTS, STRIP_PERIODS, stripEnd } from "../-lib/view.ts";
import { useEventExclusion } from "../../-lib/use-event-exclusion.ts";
import { BreakdownSkeleton } from "./breakdown-skeleton.tsx";
import { CashFlow } from "./cash-flow.tsx";
import { CategoryTrend } from "./category-trend.tsx";
import { Largest } from "./largest.tsx";
import { MonthChanges } from "./month-changes.tsx";
import { MoreScreens } from "./more-screens.tsx";
import { NetCard } from "./net-card.tsx";
import { ChartTabs, GroupingTabs } from "./view-tabs.tsx";
import { WorthCard } from "./worth-card.tsx";

const route = getRouteApi("/(app)/analytics/");

export function BreakdownContent({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const locale = useSelector(localeAtom);
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const month = search.month ?? now;
  const unit = search.unit ?? "month";
  // the period's first month, which names it
  const selected = unitStart(month, unit);
  const kind = search.kind ?? "expense";
  const optional = kind === "expense" && search.optional === true;
  const creditPayments = useSelector(includeCreditPayments.atom);
  const canIncludePayments = kind === "expense" && !optional;
  const withPayments = canIncludePayments && creditPayments;
  const by = search.by ?? "category";
  // cash flow has both sides whole. Not with only some categories on show: part of the expenses
  // against all the income is no flow
  const whole = !optional && !search.categories?.length && !search.excludeCategories?.length;
  const chart =
    search.chart === undefined || (search.chart === "flow" && !whole) ? "donut" : search.chart;
  const phone = usePhone();
  const [focusedGroup, setFocusedGroup] = useState<string | null>(null);
  const last = stripEnd(month, now, unit);
  const count = STRIP_PERIODS[unit];
  const first = shiftUnit(last, 1 - count, unit);
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const firstMonth = useFirstMonth();
  // what the period is compared with under each base; the page compares with the picked one, if any
  const options = useMemo(
    () => comparisons(month, { today, startDay, first: firstMonth, unit }),
    [month, today, startDay, firstMonth, unit],
  );
  const compared = search.compare && options[search.compare];
  // the strip's periods and, before the chosen one, a year or the typical base's three periods,
  // whichever reaches further back: every base falls in them
  const [earliest = selected] = [
    shiftMonth(selected, -12),
    shiftUnit(selected, -TYPICAL_MONTHS, unit),
    shiftMonth(first, -1),
  ].sort();
  const { accounts, categories, excludeAccounts, excludeCategories } = search;
  const excluded = useEventExclusion(ledger, search.withoutEvents);
  const filters = useMemo(
    () => ({
      accounts,
      categories,
      excludeAccounts,
      excludeCategories,
      withoutEvents: excluded ? true : undefined,
    }),
    [accounts, categories, excludeAccounts, excludeCategories, excluded],
  );
  const { transactions: filtered, ctx } = useAnalyticsData(
    ledger,
    base,
    earliest,
    shiftMonth(last, UNIT_MONTHS[unit] - 1),
    today,
    filters,
  );

  const transactions = useMemo(
    () => (excluded ? filtered?.filter((t) => !excluded(t)) : filtered),
    [filtered, excluded],
  );

  const set = (patch: Partial<typeof search>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
  const show = (next: Month) =>
    void navigate({ search: (prev) => ({ ...prev, month: next === now ? undefined : next }) });

  const days = compared?.days;
  const data = useMemo(() => {
    if (!transactions) {
      return null;
    }
    const options = { optional, unit, includeCreditPayments: withPayments };
    const monthsOf = (list: typeof transactions) =>
      Array.from({ length: count }, (_, i) =>
        monthBreakdown(list, shiftUnit(first, i, unit), kind, by, ctx, options),
      );
    const months = monthsOf(transactions);
    return {
      breakdown: monthBreakdown(transactions, month, kind, by, ctx, {
        ...options,
        largestLimit: 8,
        compare: compared?.ranges ?? [],
      }),
      // whole periods for the strip and the trend chart
      months,
      // What changed's six periods: while the period runs, each earlier one cut to the same days, so
      // its shapes set like against like
      changes:
        days === undefined ? months : monthsOf(sameDays(transactions, month, days, startDay, unit)),
    };
  }, [
    transactions,
    month,
    unit,
    count,
    kind,
    by,
    ctx,
    first,
    optional,
    withPayments,
    compared,
    days,
    startDay,
  ]);
  // both sides by category, whichever side and grouping the rest of the page is on
  const flow = useMemo(() => {
    if (!transactions || chart !== "flow") {
      return null;
    }
    const side = (of: "income" | "expense") =>
      monthBreakdown(transactions, month, of, "category", ctx, {
        unit,
        includeCreditPayments: of === "expense" && creditPayments,
      });
    return { income: side("income"), expense: side("expense") };
  }, [transactions, chart, month, unit, ctx, creditPayments]);
  // on a phone both sides open the page, whole: a category's part of them is no result
  const net = useMemo(() => {
    if (!transactions || !phone || !whole) {
      return null;
    }
    const total = (of: "income" | "expense") =>
      monthBreakdown(transactions, month, of, "category", ctx, {
        unit,
        includeCreditPayments: of === "expense" && creditPayments,
      }).total;
    return { income: total("income"), expense: total("expense") };
  }, [transactions, phone, whole, month, unit, ctx, creditPayments]);
  if (!data) {
    return <BreakdownSkeleton />;
  }

  const { breakdown: b } = data;
  const currency = ledger.currencyOf(b.total.instrument);
  const tone = kind === "income" ? "income" : "plain";
  const phrase = compared && comparedPhrase(compared, locale);
  const title =
    kind === "income"
      ? m.overview_income()
      : optional
        ? m.analytics_optional_expenses()
        : withPayments
          ? m.overview_expenses_with_credit()
          : m.overview_expenses();
  const byId = new Map((transactions ?? []).map((t) => [t.id, t]));
  const range = unitRange(month, unit, startDay);
  const { first: from, last: to } = rangeDays(range);
  const into = { ...filters, from, to };
  // periods before the ledger's first are not zeros: averages and shapes leave them out
  const since = firstMonth === undefined ? undefined : unitStart(firstMonth, unit);
  // more spending is not good news; more income is
  const better = (delta: number) => (kind === "income" ? delta > 0 : delta < 0);

  const blocks = {
    summary: (
      <Card className="@container">
        <CardContent className="grid items-center gap-x-12 gap-y-4 @3xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-2 @3xl:order-last">
            <div className="type-body text-muted-foreground">{title}</div>
            <div className="flex flex-wrap items-center gap-3">
              <ValuedAmount
                value={b.total}
                rates={b.rates}
                currency={currency}
                tone={tone}
                size="headline"
              />
              {b.change !== null && (
                <DeltaPill tone={better(b.change) ? "income" : "neutral"}>
                  {formatChange(b.change, locale)}
                </DeltaPill>
              )}
            </div>
            {/* what it is compared with; nothing when the ledger does not reach back to it */}
            {phrase !== undefined && (
              <div className="type-label font-normal text-muted-foreground">
                <Amount value={b.previous} currency={currency} tone="muted" size="label" /> {phrase}
              </div>
            )}
          </div>
          <MonthStrip
            strip={data.months}
            unit={unit}
            selected={selected}
            tone={tone}
            currency={currency}
            onPick={show}
          />
        </CardContent>
      </Card>
    ),
    chart: (
      <Card
        className="gap-6"
        role="region"
        aria-label={
          chart === "flow"
            ? m.flow_title()
            : by === "category"
              ? m.analytics_by_category_title({ kind: title })
              : m.analytics_by_payee_title({ kind: title })
        }
      >
        <CardHeader className="flex flex-wrap justify-between">
          <ChartTabs
            charts={whole ? BREAKDOWN_CHARTS : BREAKDOWN_CHARTS.filter((c) => c !== "flow")}
            value={chart}
            unit={unit}
            onValueChange={(next) => set({ chart: next === "donut" ? undefined : next })}
          />
          {/* on a phone the diagram leaves it out: the row would hold nothing else */}
          <div
            className={cn(
              "flex items-center gap-1 empty:hidden",
              chart === "flow" ? "max-sm:hidden" : "max-sm:w-full",
            )}
          >
            {chart !== "flow" && (
              <GroupingTabs
                value={by}
                onValueChange={(next) => set({ by: next === "category" ? undefined : next })}
              />
            )}
            {(canIncludePayments || chart === "flow") && <RepaymentsMenu className="ml-auto" />}
          </div>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col">
          {flow ? (
            <CashFlow {...flow} unit={unit} range={range} filters={filters} ledger={ledger} />
          ) : (
            <BreakdownBlock
              className="flex-1"
              breakdown={b}
              ledger={ledger}
              title={title}
              detail={unitName(selected, unit, locale)}
              chart={chart === "tiles" || chart === "bubbles" ? chart : "donut"}
              donutSize={BREAKDOWN_HEIGHT}
              showChange={compared !== undefined}
              steady
              into={into}
              replacement={
                chart === "trend" ? (
                  <CategoryTrend
                    months={data.months}
                    since={since}
                    selected={selected}
                    focusedGroup={focusedGroup}
                    ledger={ledger}
                  />
                ) : undefined
              }
            />
          )}
        </CardContent>
      </Card>
    ),
    changes: compared && (
      <MonthChanges
        months={data.changes.filter((b) => since === undefined || b.month >= since)}
        selected={selected}
        breakdown={b}
        sameDays={days !== undefined}
        comparedName={comparedName(month, compared, locale)}
        selectedGroup={focusedGroup}
        onSelectGroup={(key) => {
          const next = focusedGroup === key ? null : key;
          setFocusedGroup(next);
          if (next !== null && chart !== "trend") {
            set({ chart: "trend" });
          }
        }}
        ledger={ledger}
      />
    ),
    largest: (
      <Largest
        largest={b.largest}
        transactionsById={byId}
        count={(transactions ?? []).filter((t) => t.date >= range.from && t.date < range.to).length}
        unit={unit}
        range={range}
        filters={filters}
        ledger={ledger}
      />
    ),
  };
  return (
    <>
      {net && <NetCard {...net} ledger={ledger} />}
      <PageBlocks page="analytics" blocks={blocks} />
      {phone && <WorthCard ledger={ledger} base={base} />}
      {phone && <MoreScreens />}
    </>
  );
}
