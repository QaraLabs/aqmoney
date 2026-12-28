import { CreditCardIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useMemo, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { KindSwitch } from "#/components/kind-switch.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Progress } from "#/components/ui/progress.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { monthBreakdown, type BreakdownKind } from "#/lib/breakdown.ts";
import { categoryColor } from "#/lib/category.ts";
import { currencyFormat, includeCreditPayments } from "#/lib/device-preferences.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { formatMoney, negate, subtractMoney } from "#/lib/money.ts";
import { currentMonth, isoDate, monthRange, type Month } from "#/lib/month.ts";
import { monthToSearch } from "#/lib/period.ts";
import { eachDay, shiftDate } from "#/lib/rates.ts";
import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import { useBudgets, useSaveBudget } from "#/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import { budgetRow, budgetView, leftOfPlan, usedShare, type BudgetLine } from "../-lib/budget.ts";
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
  const withRepayments = useSelector(includeCreditPayments.atom);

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
            repaymentRates: withRepayments ? ctx.rates : undefined,
            breakdown: monthBreakdown(transactions, month, kind, "category", ctx, {
              includeCreditPayments: withRepayments,
            }),
          })
        : undefined,
    [transactions, budgets, markers, month, kind, ledger, ctx, filtered, withRepayments],
  );
  const [showArchived, setShowArchived] = useState(false);
  if (!view) return null;
  const currency = ledger.currencyOf(ledger.currency);
  const left = leftOfPlan(kind, view);
  const outside = view.repayments
    ? subtractMoney(
        subtractMoney(view.actual, view.repayments.actual),
        subtractMoney(view.inPlan, view.repayments.inPlan),
      )
    : subtractMoney(view.actual, view.inPlan);
  const outsideText = formatMoney(outside, currency, locale, { format });
  // without its plan, a category with nothing recorded has nothing to say
  const groups = filtered
    ? view.groups
        .filter((group) => group.actual.units !== 0)
        .map((group) => ({ ...group, lines: group.lines.filter((l) => l.actual.units !== 0) }))
    : view.groups;
  const archived = groups.some((g) => g.tag.archive || g.lines.some((line) => line.tag.archive));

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
        <dl className="grid grid-cols-3 gap-4 sm:gap-x-12">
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
          {view.repayments && (
            <BudgetRow
              line={{ ...view.repayments, tag: null }}
              ledger={ledger}
              month={month}
              kind={kind}
              editable={false}
              planned={!filtered}
              pace={pace}
            />
          )}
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

// One category: its chip and name, what was spent of its limit (typed in place), the bar, and what is
// left of it or how far over it is.
function BudgetRow({
  line,
  ledger,
  month,
  kind,
  editable,
  planned,
  pace,
  own = false,
}: {
  line: BudgetLine | (Pick<BudgetLine, "plan" | "actual" | "inPlan"> & { tag: null });
  ledger: Ledger;
  month: Month;
  kind: BreakdownKind;
  /** A category with subcategories shows their sum; its own part is a line under it. */
  editable: boolean;
  /** What it took is measured against its plan. */
  planned: boolean;
  /** Today's position in the current month (0–100), or undefined for other months. */
  pace: number | undefined;
  /** The category's own part, beside its subcategories. */
  own?: boolean;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const currency = ledger.currencyOf(ledger.currency);
  const save = useSaveBudget();
  const share = planned ? usedShare(line) : null;
  const over = share !== null && share > 1 && kind === "expense";
  const left = leftOfPlan(kind, line).value;
  const tag = line.tag;
  const name = !tag
    ? m.overview_credit_payments()
    : own
      ? m.plan_budget_own({ name: tag.title })
      : tag.title;

  return (
    <div className={cn("flex gap-3", share === null ? "items-center" : "items-start")}>
      {!tag ? (
        <IconChip className="h-7">
          <CreditCardIcon aria-hidden />
        </IconChip>
      ) : own ? (
        <span className="w-chip-sm shrink-0" />
      ) : (
        <IconChip
          size={tag.parent === null ? undefined : "sm"}
          // on the name's line, whatever stands under it
          className="h-7"
          color={categoryColor(tag, ledger.tagsById)}
        >
          <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
        </IconChip>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-h-7 items-center gap-1">
          <span className="flex min-w-0 flex-1">
            {tag ? (
              <Link
                to="/transactions"
                search={{
                  categories: [tag.id],
                  ...monthToSearch(month, ledger.user.monthStartDay),
                }}
                className="truncate rounded-md leading-7 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {name}
                {tag.archive && <span className="text-faint"> · {m.accounts_archived()}</span>}
              </Link>
            ) : (
              <span className="truncate leading-7">{name}</span>
            )}
          </span>
          <Amount value={line.actual} currency={currency} tone={over ? "negative" : "plain"} />
          {planned && line.plan.units > 0 && (
            <span aria-hidden className="type-label text-muted-foreground">
              /
            </span>
          )}
          {editable && line.tag ? (
            <PlanField
              variant="quiet"
              plan={line.plan}
              locked={line.locked}
              row={line.row}
              month={month}
              tag={line.tag.id}
              kind={kind}
              user={ledger.user.id}
              label={m.plan_budget_field({ name })}
              className={cn("-mr-2 shrink-0", line.plan.units > 0 ? "-ml-3" : "-ml-1")}
            />
          ) : (
            planned &&
            line.plan.units > 0 && (
              <Amount value={line.plan} currency={currency} size="label" tone="muted" />
            )
          )}
        </div>
        {share !== null && <LimitBar share={share} over={over} pace={pace} name={name} />}
        {share !== null && kind === "expense" && left.units !== 0 && (
          <div className="flex flex-wrap items-center gap-x-2">
            <p className={over ? "type-label text-negative" : "type-label text-muted-foreground"}>
              {over
                ? m.plan_budget_row_over({
                    amount: formatMoney(negate(left), currency, locale, { format }),
                  })
                : m.plan_budget_row_left({
                    amount: formatMoney(left, currency, locale, { format }),
                  })}
            </p>
            {over && editable && line.tag && tag && (
              <Button
                variant="quiet"
                size="xs"
                aria-label={m.plan_budget_cover_category({ name })}
                disabled={save.isPending}
                onClick={() =>
                  save.mutate(
                    budgetRow(
                      { month, tag: tag.id, kind, amount: line.actual.units },
                      line.row,
                      ledger.user.id,
                    ),
                    {
                      onError: () =>
                        toast.add({
                          title: m.editor_save_failed(),
                          description: m.editor_undone(),
                          type: "error",
                        }),
                    },
                  )
                }
              >
                {m.plan_budget_cover()}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// The whole bar is the limit; past it, the whole bar is what was spent, the part over it in red.
function LimitBar({
  share,
  over,
  pace,
  name,
}: {
  share: number;
  over: boolean;
  pace: number | undefined;
  name: string;
}) {
  const locale = useSelector(localeAtom);
  if (!over)
    return (
      <Progress
        value={Math.min(share, 1) * 100}
        marker={pace}
        markerLabel={m.plan_pace_today()}
        aria-label={m.plan_budget_progress({ name })}
      />
    );
  return (
    <div
      role="progressbar"
      aria-label={m.plan_budget_progress({ name })}
      aria-valuenow={100}
      aria-valuetext={formatPercent(share, locale)}
      className="flex h-1.5 gap-0.5 overflow-hidden rounded-full"
    >
      <span className="bg-primary" style={{ width: `${100 / share}%` }} />
      <span className="flex-1 bg-negative" />
    </div>
  );
}
