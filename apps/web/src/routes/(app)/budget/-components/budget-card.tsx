import { IoCard, IoChevronDown } from "react-icons/io5";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useMemo, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Progress } from "#/components/ui/progress.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "#/hooks/use-today.ts";
import { monthBreakdown } from "#/lib/breakdown.ts";
import type { BreakdownKind } from "#/lib/breakdown.ts";
import { categoryColor } from "#/lib/category.ts";
import { currencyFormat, includeCreditPayments } from "#/lib/device-preferences.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { formatMoney, negate, sumMoney } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import { monthRange } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import { monthToSearch } from "#/lib/period.ts";
import { eachDay, shiftDate } from "#/lib/rates.ts";
import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import { useBudgets, useSaveBudget } from "#/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  budgetRow,
  budgetView,
  coverOverspending,
  groupShape,
  leftOfPlan,
  usedShare,
} from "../-lib/budget.ts";
import type { BudgetGroup, BudgetLine } from "../-lib/budget.ts";
import { PlanField } from "./plan-field.tsx";

// One side of the month's budget (DESIGN.md, Budget) as a table of one-line rows: the category, its
// bar, what it took, what is left and its limit, typed in place (`PlanField`). A category folds its
// subcategories, and those without a limit stand together under one row at the end. Amounts are in
// the main currency, as ZenMoney keeps budgets.

/** Holds the place of an amount in a message, to be split there. */
const SLOT = "\u0000";

/** What every row needs besides its own line. */
interface Context {
  ledger: Ledger;
  month: Month;
  kind: BreakdownKind;
  /** Only what was recorded shows: a limit covers every account, so a filter leaves them out. */
  filtered: boolean;
  /** Today's position in the current month (0–100), or undefined for other months. */
  pace: number | undefined;
  showArchived: boolean;
}

export function BudgetCard({
  ledger,
  base,
  month,
  kind,
  filters,
}: {
  ledger: Ledger;
  base: Instrument;
  month: Month;
  kind: BreakdownKind;
  filters: TransactionFilters | undefined;
}) {
  const filtered = filters !== undefined;
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  const pace = useMemo(() => {
    if (month !== now) {
      return undefined;
    }
    const range = monthRange(month, startDay);
    const days = eachDay(range.from, shiftDate(range.to, -1));
    const index = days.indexOf(today);
    return index < 0 ? undefined : ((index + 1) / days.length) * 100;
  }, [month, now, startDay, today]);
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
  // closed until asked for, unless it is all there is
  const [showUnlimited, setShowUnlimited] = useState<boolean>();
  if (!view) {
    return null;
  }

  const currency = ledger.currencyOf(ledger.currency);
  const heading = kind === "expense" ? m.overview_expenses() : m.overview_income();
  const groups = filtered ? view.groups.filter((group) => group.actual.units !== 0) : view.groups;
  const limited = groups.filter((group) => group.plan.units > 0);
  const unlimited = groups.filter((group) => group.plan.units <= 0);
  const outside = sumMoney(ledger.currency, [
    ...unlimited.map((group) => group.actual),
    view.uncategorised,
  ]);
  if (groups.length === 0 && outside.units === 0)
  // the filter leaves nothing on this side: say so, or the page would be blank
  {
    return filtered ? (
      <Card>
        <CardHeader>
          <CardTitle>{heading}</CardTitle>
          <CardAction>
            <Amount value={view.actual} currency={currency} tone="muted" />
          </CardAction>
        </CardHeader>
      </Card>
    ) : null;
  }
  const left = leftOfPlan(kind, view);
  const flat = limited.length === 0 && !view.repayments;
  const unlimitedOpen = showUnlimited ?? flat;
  const archived = groups.some((g) => g.tag.archive || g.lines.some((line) => line.tag.archive));
  const context: Context = { ledger, month, kind, filtered, pace, showArchived };
  // the sentence around what is left, which alone takes a colour
  const total = { left: SLOT, plan: formatMoney(view.plan, currency, locale, { format }) };
  const [before, after] = (
    kind === "expense"
      ? left.over
        ? m.budget_total_over(total)
        : m.budget_total_left(total)
      : left.over
        ? m.budget_total_above(total)
        : m.budget_total_to_go(total)
  ).split(SLOT);

  const rest = (
    <>
      {unlimited.map((group) => (
        <BudgetGroupRows key={group.tag.id} group={group} {...context} />
      ))}
      {view.uncategorised.units !== 0 && (
        <BudgetRow
          line={{ tag: null, plan: none(view.uncategorised), actual: view.uncategorised }}
          name={m.tx_filter_menu_uncategorised()}
          {...context}
        />
      )}
    </>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>{heading}</CardTitle>
        {view.plan.units > 0 && (
          // a narrow page has no room for the button beside the total, so it goes under it
          <CardAction className="flex flex-col-reverse items-end @3xl/page:flex-row @3xl/page:items-center @3xl/page:gap-2">
            {kind === "expense" && (
              <CoverButton groups={view.groups} month={month} user={ledger.user.id} />
            )}
            <span className="text-right type-body text-muted-foreground tabular-nums">
              {before}
              <span
                className={cn(left.over && (kind === "expense" ? "text-negative" : "text-income"))}
              >
                {formatMoney(
                  left.over && kind === "expense" ? negate(left.value) : left.value,
                  currency,
                  locale,
                  { format },
                )}
              </span>
              {after}
            </span>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-2 @3xl/page:gap-0">
        <div aria-hidden className={cn(columns, "grid pb-1 type-label text-muted-foreground")}>
          <span className="col-start-2 text-right @3xl/page:col-start-3">
            {kind === "expense" ? m.plan_budget_spent() : m.plan_budget_received()}
          </span>
          {!filtered && (
            <>
              <span className="text-right hidden @3xl/page:block">
                {kind === "expense" ? m.plan_budget_left() : m.plan_budget_to_go()}
              </span>
              {/* over the figures, which start inside their fields */}
              <span className="pr-2.25 text-right">
                {kind === "expense" ? m.budget_limit() : m.plan_budget_planned()}
              </span>
            </>
          )}
        </div>
        {view.repayments && (
          <BudgetRow
            line={{ ...view.repayments, tag: null }}
            name={m.overview_credit_payments()}
            icon={
              <IconChip size="sm">
                <IoCard aria-hidden />
              </IconChip>
            }
            measured={!filtered}
            {...context}
          />
        )}
        {limited.map((group) => (
          <BudgetGroupRows key={group.tag.id} group={group} {...context} />
        ))}
        {filtered || flat ? (
          rest
        ) : (
          <>
            <div className={rowLayout}>
              <Button
                variant="quiet"
                size="sm"
                className="-ml-3 justify-self-start @3xl/page:-ml-3.5"
                aria-expanded={unlimitedOpen}
                onClick={() => setShowUnlimited(!unlimitedOpen)}
              >
                {kind === "expense" ? m.budget_no_limit() : m.budget_no_plan()}
                <Chevron open={unlimitedOpen} />
              </Button>
              <Amount
                value={outside}
                currency={currency}
                tone="muted"
                className="text-right @3xl/page:col-start-3"
              />
            </div>
            {unlimitedOpen && rest}
          </>
        )}
        {archived && (
          <div className="-ml-3 pt-2 @3xl/page:-ml-3.5">
            <ArchivedToggle open={showArchived} onChange={setShowArchived} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const none = (like: Money): Money => ({ units: 0, instrument: like.instrument });

function Chevron({ open }: { open: boolean }) {
  return (
    <IoChevronDown
      aria-hidden
      data-icon="inline-end"
      className={cn(
        "size-4 transition-transform duration-150 motion-reduce:transition-none",
        open && "rotate-180",
      )}
    />
  );
}

// The name takes what is left, so the bars, the sums and the limits line up down the list whatever a
// row is indented by. A narrow page has two columns of figures, the wide one five.
const columns =
  "grid-cols-[minmax(0,1fr)_6.25rem_5.75rem] @3xl/page:grid-cols-[minmax(0,1fr)_8rem_7.5rem_7.5rem_7.5rem] @4xl/page:grid-cols-[minmax(0,1fr)_13rem_8rem_8rem_8rem] items-center gap-x-2 @md/page:gap-x-4";
const rowLayout = cn(columns, "grid gap-y-1 py-1.5 @3xl/page:h-11 @3xl/page:py-0");

// A category and, unfolded, its subcategories. It is folded unless that would hide a limit or
// something overspent (`groupShape`).
function BudgetGroupRows({ group, ...context }: Context & { group: BudgetGroup }) {
  const { kind, filtered, showArchived } = context;
  const shape = groupShape(group, kind);
  const [chosen, setChosen] = useState<boolean>();
  const open = chosen ?? shape.open;
  const showGroup = showArchived || !group.tag.archive;
  const lines = shape.lines.filter(
    (line) => (showArchived || !line.tag.archive) && (!filtered || line.actual.units !== 0),
  );
  if (!showGroup && lines.length === 0) {
    return null;
  }
  return (
    <>
      {showGroup && (
        <BudgetRow
          line={group}
          name={group.tag.title}
          measured={shape.measured}
          typed={shape.typed && !filtered}
          open={lines.length > 0 ? open : undefined}
          onOpenChange={setChosen}
          {...context}
        />
      )}
      {(open || !showGroup) &&
        lines.map((line) => {
          const own = line.tag.id === group.tag.id;
          return (
            <BudgetRow
              key={line.tag.id}
              line={line}
              name={own ? m.plan_budget_own({ name: line.tag.title }) : line.tag.title}
              icon={own ? <span className="size-chip-sm shrink-0" /> : undefined}
              nested={showGroup}
              measured={line.plan.units > 0 && !(own && shape.typed)}
              typed={!filtered && !(own && shape.typed)}
              {...context}
            />
          );
        })}
    </>
  );
}

// One line: the chip and the name, the bar, what was recorded, what is left and the limit. On a narrow
// page the bar goes under the name, with what is left at its end.
function BudgetRow({
  line,
  name,
  icon,
  nested = false,
  measured = false,
  typed = false,
  open,
  onOpenChange,
  ledger,
  month,
  kind,
  filtered,
  pace,
}: Context & {
  line: BudgetLine | (Pick<BudgetLine, "plan" | "actual"> & { inPlan?: Money; tag: null });
  name: string;
  /** In place of the category's own. */
  icon?: React.ReactNode;
  nested?: boolean;
  /** The plan covers all of it, so it has a bar and what is left. */
  measured?: boolean;
  /** The limit is typed on this row; otherwise it is only read. */
  typed?: boolean;
  /** Whether its subcategories show; undefined without any. */
  open?: boolean | undefined;
  onOpenChange?: (open: boolean) => void;
}) {
  const currency = ledger.currencyOf(ledger.currency);
  const { tag, plan, actual, inPlan = none(actual) } = line;
  const share = measured && !filtered ? usedShare({ plan, inPlan }) : null;
  const left = leftOfPlan(kind, { plan, inPlan });
  const over = share !== null && left.over && kind === "expense";

  return (
    <div className={rowLayout}>
      <span
        className={cn(
          "flex min-w-0 items-center gap-3 @3xl/page:gap-4",
          nested && "pl-4 @3xl/page:pl-10",
        )}
      >
        {icon ??
          (tag ? (
            <IconChip size="sm" color={categoryColor(tag, ledger.tagsById)}>
              <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
            </IconChip>
          ) : (
            <span className="size-chip-sm shrink-0" />
          ))}
        {tag ? (
          <Link
            to="/transactions"
            search={{
              categories: [tag.id],
              ...monthToSearch(month, ledger.user.monthStartDay),
            }}
            title={name}
            className="line-clamp-2 rounded-md leading-5 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {name}
            {tag.archive && <span className="text-faint"> · {m.accounts_archived()}</span>}
          </Link>
        ) : (
          <span className="line-clamp-2 leading-5">{name}</span>
        )}
        {open !== undefined && (
          <Button
            variant="quiet"
            size="icon-xs"
            className="-ml-2 @3xl/page:-ml-3"
            aria-expanded={open}
            aria-label={open ? m.plan_year_collapse({ name }) : m.plan_year_expand({ name })}
            onClick={() => onOpenChange?.(!open)}
          >
            <Chevron open={open} />
          </Button>
        )}
      </span>
      <Amount
        value={actual}
        currency={currency}
        tone={actual.units === 0 ? "muted" : "plain"}
        className="text-right @3xl/page:col-start-3"
      />
      {!filtered && (
        <span className="flex justify-end @3xl/page:col-start-5">
          {typed && tag ? (
            <PlanField
              plan={plan}
              currency={currency}
              locked={line.locked}
              row={line.row}
              month={month}
              tag={tag.id}
              kind={kind}
              user={ledger.user.id}
              label={m.plan_budget_field({ name })}
            />
          ) : (
            share !== null && (
              <Amount value={plan} currency={currency} tone="muted" className="pr-2.25" />
            )
          )}
        </span>
      )}
      {share !== null && (
        <>
          <div
            className={cn(
              "col-start-1 row-start-2 @3xl/page:col-start-2 @3xl/page:row-start-1 @3xl/page:pl-0",
              nested ? "pl-14" : "pl-10",
            )}
          >
            <LimitBar share={share} over={over} pace={pace} name={name} />
          </div>
          <span className="col-span-2 col-start-2 row-start-2 flex items-baseline justify-end gap-2 @3xl/page:col-span-1 @3xl/page:col-start-4 @3xl/page:row-start-1">
            <span className="type-label text-muted-foreground @3xl/page:hidden">
              {kind === "expense" ? m.plan_budget_left() : m.plan_budget_to_go()}
            </span>
            {over && typed && tag ? (
              <CoverMenu line={line} left={left.value} name={name} month={month} ledger={ledger} />
            ) : (
              <Amount
                value={left.value}
                currency={currency}
                tone={
                  over
                    ? "negative"
                    : left.over
                      ? "income"
                      : left.value.units === 0
                        ? "muted"
                        : "plain"
                }
              />
            )}
          </span>
        </>
      )}
    </div>
  );
}

const saveFailed = () =>
  toast.add({
    title: m.editor_save_failed(),
    description: m.editor_undone(),
    type: "error",
  });

// Raises every overspent limit to what was spent, in one save. It replaces limits typed by hand, so
// it can be undone.
function CoverButton({
  groups,
  month,
  user,
}: {
  groups: ReadonlyArray<BudgetGroup>;
  month: Month;
  user: number;
}) {
  const save = useSaveBudget();
  const raised = coverOverspending(groups);
  if (raised.length === 0) {
    return null;
  }
  const rowOf = (line: BudgetLine, amount: Money | null) =>
    budgetRow(
      { month, tag: line.tag.id, kind: "expense", amount: amount?.units ?? null },
      line.row,
      user,
    );
  const cover = () =>
    void save.mutateAsync(raised.map(({ line, amount }) => rowOf(line, amount))).then(() => {
      const shown = toast.add({
        title: m.budget_covered(),
        type: "success",
        timeout: 10_000,
        actionProps: {
          children: m.undo(),
          onClick: () => {
            toast.close(shown);
            save
              .mutateAsync(raised.map(({ line }) => line.row ?? rowOf(line, null)))
              .catch(saveFailed);
          },
        },
      });
    }, saveFailed);
  return (
    <Button
      variant="quiet"
      size="sm"
      className="-mr-3 @3xl/page:mr-0"
      disabled={save.isPending}
      onClick={cover}
    >
      {m.budget_cover()}
    </Button>
  );
}

// What a category is over by, which opens the one thing to do about it: raising its limit to what
// was spent.
function CoverMenu({
  line,
  left,
  name,
  month,
  ledger,
}: {
  line: BudgetLine;
  left: Money;
  name: string;
  month: Month;
  ledger: Ledger;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const save = useSaveBudget();
  const currency = ledger.currencyOf(ledger.currency);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="quiet"
            size="xs"
            className="-mr-2.5"
            disabled={save.isPending}
            aria-label={m.plan_budget_row_over({
              amount: formatMoney(negate(left), currency, locale, { format }),
            })}
          />
        }
      >
        <Amount value={left} currency={currency} tone="negative" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        <DropdownMenuItem
          aria-label={m.plan_budget_cover_category({ name })}
          onClick={() =>
            save.mutate(
              budgetRow(
                { month, tag: line.tag.id, kind: "expense", amount: line.inPlan.units },
                line.row,
                ledger.user.id,
              ),
              {
                onError: saveFailed,
              },
            )
          }
        >
          {m.budget_raise_limit({
            amount: formatMoney(line.inPlan, currency, locale, { format }),
          })}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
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
  if (!over) {
    return (
      <Progress
        value={Math.min(share, 1) * 100}
        marker={share < 1 ? pace : undefined}
        markerLabel={m.plan_pace_today()}
        aria-label={m.plan_budget_progress({ name })}
      />
    );
  }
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
