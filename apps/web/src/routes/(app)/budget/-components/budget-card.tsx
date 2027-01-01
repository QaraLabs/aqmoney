import { IoCard, IoChevronDown, IoGrid, IoReceipt } from "react-icons/io5";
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
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { monthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { currencyFormat, includeCreditPayments } from "@aqmoney/core/lib/device-preferences.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney, negate, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthRange } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { monthToSearch } from "@aqmoney/core/lib/period.ts";
import { eachDay, shiftDate } from "@aqmoney/core/lib/rates.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import { useBudgets } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import {
  budgetView,
  coverOverspending,
  finishBudget,
  finishGroup,
  finishLine,
  groupShape,
  hasFinishWork,
  leftOfPlan,
  usedShare,
} from "@aqmoney/core/budget/budget.ts";
import type { BudgetGroup, BudgetLine, FinishBudgetPlan } from "@aqmoney/core/budget/budget.ts";
import { CategoryLines, LineFace, PlanLine } from "./budget-lines.tsx";
import { CoverButton, FinishButton } from "./cover-button.tsx";
import { LimitBar } from "./limit-bar.tsx";
import { PlanField } from "./plan-field.tsx";

// One side of the month's budget (DESIGN.md, Budget) as a table of one-line rows: the category, its
// bar, what it took, what is left and its limit, typed in place (`PlanField`). A category folds its
// subcategories, and those without a limit stand together under one row at the end, Unplanned, which a
// phone opens as a screen of its own. Amounts are in
// the main currency, as ZenMoney keeps budgets.

/** Holds the place of an amount in a message, to be split there. */
const SLOT = "\u0000";

/** What every row needs besides its own line. */
export interface Context {
  ledger: Ledger;
  month: Month;
  kind: BreakdownKind;
  /** Only what was recorded shows: a limit covers every account, so a filter leaves them out. */
  filtered: boolean;
  /** Today's position in the current month (0–100), or undefined for other months. */
  pace: number | undefined;
  showArchived: boolean;
  /** Whether finishing for the month is offered (current or past month, unfiltered). */
  canFinish: boolean;
  /** How much width the trailing action column reserves: none, one button, or two side by side. */
  actions: "none" | "one" | "both";
  /** A phone's rows are the iPhone app's (`budget-lines.tsx`). */
  phone: boolean;
}

export function BudgetCard({
  ledger,
  base,
  month,
  kind,
  filters,
  lead,
  only,
}: {
  ledger: Ledger;
  base: Instrument;
  month: Month;
  kind: BreakdownKind;
  filters: TransactionFilters | undefined;
  /** Rows before the categories. With them on a phone, the side is named over the list, and its total there too. */
  lead?: React.ReactNode;
  /** The categories without a limit alone: the screen a phone's Unplanned row opens. */
  only?: "unplanned";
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
  const phone = usePhone();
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
  const raised = kind === "expense" ? coverOverspending(view.groups) : [];
  const canFinish = !filtered && month <= now;
  const finishPlan = canFinish ? finishBudget(view, kind) : undefined;
  const flat = limited.length === 0 && !view.repayments;
  const unlimitedOpen = showUnlimited ?? flat;
  const covering = raised.length > 0;
  const finishing = finishPlan !== undefined && hasFinishWork(finishPlan);
  const actions: Context["actions"] =
    covering && finishing && hasRowWithBoth(groups, kind)
      ? "both"
      : covering || finishing
        ? "one"
        : "none";
  const context: Context = {
    ledger,
    month,
    kind,
    filtered,
    pace,
    showArchived,
    canFinish,
    actions,
    phone,
  };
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

  const unplanned = { tag: null, plan: none(outside), actual: outside };
  const unplannedIcon = phone ? (
    <IoGrid aria-hidden />
  ) : (
    <IconChip size="sm">
      <IoGrid aria-hidden />
    </IconChip>
  );
  const rest = (
    <>
      {unlimited.map((group) => (
        <BudgetGroupRows key={group.tag.id} group={group} {...context} />
      ))}
      {view.uncategorised.units !== 0 && (
        <BudgetRow
          line={{ tag: null, plan: none(view.uncategorised), actual: view.uncategorised }}
          name={m.tx_filter_menu_uncategorised()}
          icon={phone ? <IoReceipt aria-hidden /> : undefined}
          {...context}
        />
      )}
    </>
  );

  const archivedToggle = (shown: ReadonlyArray<BudgetGroup>) =>
    shown.some((g) => g.tag.archive || g.lines.some((line) => line.tag.archive)) && (
      <div className="-ml-3 pt-2 @3xl/page:-ml-3.5">
        <ArchivedToggle open={showArchived} onChange={setShowArchived} />
      </div>
    );

  const all = (covering || finishing) && (
    <div
      className={
        phone
          ? "flex gap-2 pb-2"
          : "-mt-2 -mr-2.5 flex flex-wrap items-center justify-end gap-1 pb-1"
      }
    >
      {covering && (
        <CoverButton
          raised={raised}
          month={month}
          user={ledger.user.id}
          variant={phone ? "secondary" : "quiet"}
          size={phone ? "sm" : "xs"}
        >
          {m.budget_cover()}
        </CoverButton>
      )}
      {finishing && (
        <FinishButton
          plan={finishPlan}
          month={month}
          kind={kind}
          user={ledger.user.id}
          variant={phone ? "secondary" : "quiet"}
          size={phone ? "sm" : "xs"}
        >
          {m.budget_finish()}
        </FinishButton>
      )}
    </div>
  );

  if (only) {
    return (
      <Card plain={phone}>
        <CardHeader>
          <CardTitle>{heading}</CardTitle>
          <CardAction>
            <Amount value={outside} currency={currency} tone="muted" />
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 max-sm:gap-0 @3xl/page:gap-0">
          {rest}
          {archivedToggle(unlimited)}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card plain={phone} className={phone && lead ? "-mt-6" : undefined}>
      <CardHeader className={phone && lead ? "sr-only" : undefined}>
        <CardTitle>{heading}</CardTitle>
        {view.plan.units > 0 && (
          <CardAction className="text-right type-body text-muted-foreground tabular-nums">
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
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-2 max-sm:gap-0 @3xl/page:gap-0">
        {!phone && all}
        <div
          className={cn(
            columnsOf(actions),
            "grid pb-1 type-label text-muted-foreground max-sm:hidden",
          )}
        >
          <span
            aria-hidden
            className="col-start-2 row-start-1 text-right @3xl/page:col-start-3 @3xl/page:row-start-1"
          >
            {kind === "expense" ? m.plan_budget_spent() : m.plan_budget_received()}
          </span>
          {!filtered && (
            <>
              <span
                aria-hidden
                className="hidden text-right @3xl/page:col-start-4 @3xl/page:row-start-1 @3xl/page:block"
              >
                {kind === "expense" ? m.plan_budget_left() : m.plan_budget_to_go()}
              </span>
              {/* over the figures, which start inside their fields */}
              <span
                aria-hidden
                className="col-start-3 row-start-1 pr-2.25 text-right @3xl/page:col-start-5 @3xl/page:row-start-1"
              >
                {kind === "expense" ? m.budget_limit() : m.plan_budget_planned()}
              </span>
            </>
          )}
        </div>
        {phone && all}
        {lead}
        {view.repayments && (
          <BudgetRow
            line={{ ...view.repayments, tag: null }}
            name={m.overview_credit_payments()}
            icon={
              phone ? (
                <IoCard aria-hidden />
              ) : (
                <IconChip size="sm">
                  <IoCard aria-hidden />
                </IconChip>
              )
            }
            measured={!filtered}
            finishPlan={
              canFinish && view.repayments.pending.length > 0
                ? { budgets: [], markers: view.repayments.pending }
                : undefined
            }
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
            {phone ? (
              <Link
                to="/budget/unplanned"
                search={{ month: month === now ? undefined : month, kind: sideParam(kind) }}
                className="rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:opacity-60"
              >
                <LineFace
                  line={{ ...unplanned, inPlan: unplanned.plan }}
                  name={m.budget_unplanned()}
                  icon={unplannedIcon}
                  opens
                  {...context}
                />
              </Link>
            ) : (
              <BudgetRow
                line={unplanned}
                name={m.budget_unplanned()}
                icon={unplannedIcon}
                open={unlimitedOpen}
                onOpenChange={setShowUnlimited}
                {...context}
              />
            )}
            {!phone && unlimitedOpen && rest}
          </>
        )}
        {archivedToggle(phone && !filtered && !flat ? limited : groups)}
      </CardContent>
    </Card>
  );
}

/** A side in the URL, where expenses are the one it goes without. */
const sideParam = (kind: BreakdownKind) => (kind === "income" ? kind : undefined);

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

function hasRowWithBoth(groups: ReadonlyArray<BudgetGroup>, kind: BreakdownKind): boolean {
  if (kind !== "expense") {
    return false;
  }
  const over = (line: Pick<BudgetLine, "plan" | "inPlan">) =>
    line.plan.units > 0 && leftOfPlan(kind, line).over;
  return groups.some((group) => {
    const shape = groupShape(group, kind);
    if (shape.typed) {
      return shape.measured && over(group) && hasFinishWork(finishGroup(group, kind));
    }
    return shape.lines.some((line) => over(line) && hasFinishWork(finishLine(line, group, kind)));
  });
}

// The name takes what is left, so the bars, the sums and the limits line up down the list whatever a
// row is indented by. A narrow page has two columns of figures, the wide one five, and a sixth for
// Cover / Finish buttons while there are any, which the bar makes room for.
const columnsOf = (actions: Context["actions"]) =>
  cn(
    "grid-cols-[minmax(0,1fr)_6.25rem_5.75rem] items-center gap-x-2 @md/page:gap-x-4",
    actions === "both"
      ? "@3xl/page:grid-cols-[minmax(0,1fr)_3rem_6rem_6rem_6rem_10.5rem] @4xl/page:grid-cols-[minmax(0,1fr)_5.5rem_7rem_7rem_7rem_10.5rem]"
      : actions === "one"
        ? "@3xl/page:grid-cols-[minmax(0,1fr)_3rem_6.75rem_6.75rem_6.75rem_6.25rem] @4xl/page:grid-cols-[minmax(0,1fr)_8rem_8rem_8rem_8rem_6.25rem]"
        : "@3xl/page:grid-cols-[minmax(0,1fr)_8rem_7.5rem_7.5rem_7.5rem] @4xl/page:grid-cols-[minmax(0,1fr)_13rem_8rem_8rem_8rem]",
  );
const rowLayout = (actions: Context["actions"]) =>
  cn(columnsOf(actions), "grid gap-y-1 py-1.5 @3xl/page:h-11 @3xl/page:py-0");

// A category and, unfolded, its subcategories. It is folded unless that would hide a limit or
// something overspent (`groupShape`).
function BudgetGroupRows({ group, ...context }: Context & { group: BudgetGroup }) {
  const { kind, filtered, showArchived, canFinish } = context;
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
  if (context.phone) {
    return <CategoryLines group={group} shape={shape} lines={lines} {...context} />;
  }
  const groupTyped = shape.typed && !filtered;
  return (
    <>
      {showGroup && (
        <BudgetRow
          line={group}
          name={group.tag.title}
          measured={shape.measured}
          typed={groupTyped}
          finishPlan={canFinish && groupTyped ? finishGroup(group, kind) : undefined}
          open={lines.length > 0 ? open : undefined}
          onOpenChange={setChosen}
          {...context}
        />
      )}
      {(open || !showGroup) &&
        lines.map((line) => {
          const own = line.tag.id === group.tag.id;
          const lineTyped = !filtered && !(own && shape.typed);
          return (
            <BudgetRow
              key={line.tag.id}
              line={line}
              name={own ? m.plan_budget_own({ name: line.tag.title }) : line.tag.title}
              icon={own ? <span className="size-chip-sm shrink-0" /> : undefined}
              nested={showGroup}
              measured={line.plan.units > 0 && !(own && shape.typed)}
              typed={lineTyped}
              finishPlan={canFinish && lineTyped ? finishLine(line, group, kind) : undefined}
              {...context}
            />
          );
        })}
    </>
  );
}

// One line: the chip and the name, the bar, what was recorded, what is left and the limit. On a narrow
// page the bar goes under the name, with what is left at its end. Every cell
// names its place, so none moves with what another row or width leaves out.
function BudgetRow({
  line,
  name,
  icon,
  nested = false,
  measured = false,
  typed = false,
  finishPlan,
  open,
  onOpenChange,
  ledger,
  month,
  kind,
  filtered,
  pace,
  actions,
  phone,
}: Context & {
  line:
    | BudgetLine
    | (Pick<BudgetLine, "plan" | "actual"> & { inPlan?: Money; ahead?: Money; tag: null });
  name: string;
  /** In place of the category's own. */
  icon?: React.ReactNode;
  nested?: boolean;
  /** The plan covers all of it, so it has a bar and what is left. */
  measured?: boolean;
  /** The limit is typed on this row; otherwise it is only read. */
  typed?: boolean;
  /** Remaining limits and open planned markers this row can close for the month. */
  finishPlan?: FinishBudgetPlan | undefined;
  /** Whether its subcategories show; undefined without any. */
  open?: boolean | undefined;
  onOpenChange?: (open: boolean) => void;
}) {
  const currency = ledger.currencyOf(ledger.currency);
  const { tag, plan, actual, inPlan = none(actual) } = line;
  const share = measured && !filtered ? usedShare({ plan, inPlan }) : null;
  const left = leftOfPlan(kind, { plan, inPlan });
  const over = share !== null && left.over && kind === "expense";
  const coverable = over && typed && tag !== null;
  const finishable = finishPlan !== undefined && hasFinishWork(finishPlan);
  const both = coverable && finishable;
  if (phone) {
    return (
      <PlanLine
        line={{ ...line, inPlan }}
        name={name}
        icon={icon}
        finishPlan={finishPlan}
        ledger={ledger}
        month={month}
        kind={kind}
        filtered={filtered}
        pace={pace}
      />
    );
  }

  return (
    <div className={rowLayout(actions)}>
      <span
        className={cn(
          "col-start-1 row-start-1 flex min-w-0 items-center gap-3 @3xl/page:gap-4",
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
            className="line-clamp-2 rounded-md leading-5 wrap-break-word outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
        className="col-start-2 row-start-1 text-right @3xl/page:col-start-3"
      />
      {!filtered && (
        <span className="col-start-3 row-start-1 flex justify-end @3xl/page:col-start-5">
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
          <span
            className={cn(
              "col-start-2 row-start-2 flex items-baseline justify-end gap-2 @3xl/page:col-span-1 @3xl/page:col-start-4 @3xl/page:row-start-1",
              (!coverable && !finishable) || both ? "col-span-2" : undefined,
            )}
          >
            <span
              className={cn(
                "type-label text-muted-foreground @3xl/page:hidden",
                (coverable || finishable) && !both && "sr-only",
              )}
            >
              {kind === "expense" ? m.plan_budget_left() : m.plan_budget_to_go()}
            </span>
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
          </span>
        </>
      )}
      {/* at the end of the row on wide screens, under the limit on narrow pages */}
      {(coverable || finishable) && (
        <span
          className={cn(
            "-mr-2.5 flex items-center justify-end gap-0.5 @3xl/page:col-span-1 @3xl/page:col-start-6 @3xl/page:row-start-1",
            both ? "col-span-full row-start-3" : "col-start-3 row-start-2 justify-self-end",
          )}
        >
          {coverable && (
            <CoverButton
              raised={[{ line, amount: inPlan }]}
              month={month}
              user={ledger.user.id}
              size="xs"
              aria-label={m.plan_budget_cover_category({ name })}
            >
              {m.budget_cover_one()}
            </CoverButton>
          )}
          {finishable && (
            <FinishButton
              plan={finishPlan}
              month={month}
              kind={kind}
              user={ledger.user.id}
              size="xs"
              aria-label={m.plan_budget_finish_category({ name })}
            >
              {m.budget_finish_one()}
            </FinishButton>
          )}
        </span>
      )}
    </div>
  );
}
