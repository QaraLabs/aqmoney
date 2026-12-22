import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { KindSwitch } from "#/components/kind-switch.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Progress } from "#/components/ui/progress.tsx";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { monthBreakdown, type BreakdownKind } from "#/lib/breakdown.ts";
import { categoryColor } from "#/lib/category.ts";
import { currencyFormat } from "#/lib/device-preferences.ts";
import { localeAtom } from "#/lib/locale.ts";
import { amountInputText, formatMoney, subtractMoney } from "#/lib/money.ts";
import { currentMonth, isoDate, monthRange, type Month } from "#/lib/month.ts";
import { eachDay, shiftDate } from "#/lib/rates.ts";
import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import { useBudgets } from "#/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import { budgetView, leftOfPlan, usedShare, type BudgetLine } from "../-lib/budget.ts";
import { PlanField } from "./plan-field.tsx";

// The month's budget (DESIGN.md, Plans): the total planned against the total, then each category
// with its bar, what it took of its plan and what is left, its subcategories under it, and its plan
// typed in place (`PlanField`). Amounts are in the main currency, as ZenMoney keeps budgets.
// Income short of its plan is still to come, not overspent: it reads "To go", in plain ink.

export function BudgetCard({
  ledger,
  base,
  month,
  kind,
  filters,
  onKindChange,
}: {
  ledger: Ledger;
  base: Instrument;
  month: Month;
  kind: BreakdownKind;
  /** With any, only what was recorded shows: a limit covers every account (`FilteredNote`). */
  filters: TransactionFilters | undefined;
  onKindChange: (kind: BreakdownKind) => void;
}) {
  const filtered = filters !== undefined;
  const today = isoDate(new Date());
  const startDay = ledger.user.monthStartDay;
  const pace = useMemo(() => {
    if (month !== currentMonth(startDay)) return undefined;
    const range = monthRange(month, startDay);
    const days = eachDay(range.from, shiftDate(range.to, -1));
    if (days.length === 0) return undefined;
    const index = days.indexOf(today);
    if (index < 0) return undefined;
    return ((index + 1) / days.length) * 100;
  }, [month, startDay, today]);
  const { transactions, ctx } = useAnalyticsData(ledger, base, month, month, today, filters);
  const budgets = useBudgets(month, month).data;
  const markers = useReminderMarkers().data;
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);

  const view = useMemo(
    () =>
      transactions && budgets && markers
        ? budgetView({
            month,
            kind,
            monthStartDay: ledger.user.monthStartDay,
            currency: ledger.currency,
            rates: ledger.instruments,
            tags: ledger.tags,
            tagsById: ledger.tagsById,
            accountsById: ledger.accountsById,
            budgets: filtered ? [] : budgets,
            markers: filtered ? [] : markers,
            breakdown: monthBreakdown(transactions, month, kind, "category", ctx),
          })
        : undefined,
    [transactions, budgets, markers, month, kind, ledger, ctx, filtered],
  );
  const [showArchived, setShowArchived] = useState(false);
  if (!view) return null;
  const currency = ledger.currencyOf(ledger.currency);
  const left = leftOfPlan(kind, view);
  const outside = subtractMoney(view.actual, view.inPlan);
  const outsideText = formatMoney(outside, currency, locale, { format });
  // without its plan, a category with nothing recorded has nothing to say
  const groups = filtered
    ? view.groups
        .filter((group) => group.actual.units !== 0)
        .map((group) => ({ ...group, lines: group.lines.filter((l) => l.actual.units !== 0) }))
    : view.groups;
  const archived = groups.some((g) => g.tag.archive || g.lines.some((line) => line.tag.archive));
  // every plan field is as wide as the longest plan, so the fields and bars line up
  const chars = Math.max(
    0,
    ...view.groups
      .flatMap((group) => [group, ...group.lines])
      .map((line) => amountInputText(line.plan.units, locale).length),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {filtered
            ? m.plan_budget_recorded()
            : kind === "expense"
              ? m.plan_budget_expenses()
              : m.plan_budget_income()}
        </CardTitle>
        <CardAction className="flex flex-wrap items-center justify-end gap-2">
          {archived && <ArchivedToggle open={showArchived} onChange={setShowArchived} />}
          <KindSwitch kind={kind} onKindChange={onKindChange} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <dl className="grid grid-cols-3 gap-4">
          {!filtered && (
            <div>
              <dt className="type-label text-muted-foreground">{m.plan_budget_planned()}</dt>
              <dd>
                <Amount value={view.plan} currency={currency} size="title" />
              </dd>
            </div>
          )}
          <div>
            <dt className="type-label text-muted-foreground">
              {kind === "expense" ? m.plan_budget_spent() : m.plan_budget_received()}
            </dt>
            <dd>
              <Amount
                value={filtered ? view.actual : view.inPlan}
                currency={currency}
                size="title"
              />
            </dd>
          </div>
          {!filtered && (
            <div>
              <dt className="type-label text-muted-foreground">
                {kind === "expense"
                  ? m.plan_budget_left()
                  : left.over
                    ? m.plan_budget_above_plan()
                    : m.plan_budget_to_go()}
              </dt>
              <dd>
                <Amount
                  value={left.value}
                  currency={currency}
                  size="title"
                  tone={!left.over ? "plain" : kind === "expense" ? "negative" : "income"}
                />
              </dd>
            </div>
          )}
        </dl>
        {!filtered && outside.units > 0 && (
          <p className="-mt-3 type-label text-muted-foreground">
            {kind === "expense"
              ? m.plan_budget_spent_outside({ amount: outsideText })
              : m.plan_budget_received_outside({ amount: outsideText })}
          </p>
        )}
        <div className="flex flex-col gap-5">
          {groups.map((group) => {
            const showGroup = showArchived || !group.tag.archive;
            const lines = group.lines.filter((line) => showArchived || !line.tag.archive);
            if (!showGroup && lines.length === 0) return null;
            return (
              <section key={group.tag.id} className="flex flex-col gap-3">
                {showGroup && (
                  <BudgetRow
                    line={group}
                    ledger={ledger}
                    month={month}
                    kind={kind}
                    editable={!filtered && group.lines.length === 0}
                    // plans on some subcategories say nothing of the category's whole sum
                    planned={!filtered && group.inPlan.units === group.actual.units}
                    chars={chars}
                    pace={pace}
                  />
                )}
                {lines.length > 0 && (
                  <div
                    className={
                      showGroup ? "flex flex-col gap-3 pl-12 max-sm:pl-6" : "flex flex-col gap-3"
                    }
                  >
                    {lines.map((line) => (
                      <BudgetRow
                        key={line.tag.id}
                        line={line}
                        ledger={ledger}
                        month={month}
                        kind={kind}
                        editable={!filtered}
                        planned={!filtered}
                        chars={chars}
                        pace={pace}
                        own={line.tag.id === group.tag.id}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

// One category: its chip and name, the bar, spent of planned, and the plan field.
function BudgetRow({
  line,
  ledger,
  month,
  kind,
  editable,
  planned,
  chars,
  pace,
  own = false,
}: {
  line: BudgetLine;
  ledger: Ledger;
  month: Month;
  kind: BreakdownKind;
  /** A category with subcategories shows their sum; its own part is a line under it. */
  editable: boolean;
  /** What it took is measured against its plan. */
  planned: boolean;
  /** The width every plan field in the card makes room for (`PlanField`). */
  chars: number;
  /** Today's position in the current month (0–100), or undefined for other months. */
  pace: number | undefined;
  /** The category's own part, beside its subcategories. */
  own?: boolean;
}) {
  const currency = ledger.currencyOf(ledger.currency);
  const share = usedShare(line);
  const over = share !== null && share > 1 && kind === "expense";
  const name = own ? m.plan_budget_own({ name: line.tag.title }) : line.tag.title;

  return (
    <div className="flex items-center gap-3">
      {!own && (
        <IconChip
          size={line.tag.parent === null ? undefined : "sm"}
          color={categoryColor(line.tag, ledger.tagsById)}
        >
          <CategoryGlyph tag={line.tag} tagsById={ledger.tagsById} label={line.tag.title} />
        </IconChip>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate">
            {name}
            {line.tag.archive && <span className="text-faint"> · {m.accounts_archived()}</span>}
          </span>
          <span className="shrink-0 type-label text-muted-foreground tabular-nums">
            <Amount
              value={line.actual}
              currency={currency}
              size="label"
              tone={over ? "negative" : "muted"}
            />
            {planned && line.plan.units > 0 && (
              <>
                {" / "}
                <Amount value={line.plan} currency={currency} size="label" tone="muted" />
              </>
            )}
          </span>
        </div>
        {planned && (
          <Progress
            value={share === null ? 0 : Math.min(share, 1) * 100}
            marker={line.plan.units > 0 ? pace : undefined}
            markerLabel={m.plan_pace_today()}
            tone={over ? "negative" : "default"}
            aria-label={m.plan_budget_progress({ name })}
          />
        )}
      </div>
      {editable && (
        <PlanField
          plan={line.plan}
          locked={line.locked}
          row={line.row}
          month={month}
          tag={line.tag.id}
          kind={kind}
          user={ledger.user.id}
          label={m.plan_budget_field({ name })}
          chars={chars}
          className="shrink-0"
        />
      )}
    </div>
  );
}
