import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useState } from "react";
import { IoCalendar, IoChevronForward } from "react-icons/io5";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { BranchIcon } from "#/components/icons.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import { CardLines } from "#/components/ui/card.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney, roundUnits } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthToSearch } from "@aqmoney/core/lib/period.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import {
  finishGroup,
  finishLine,
  hasFinishWork,
  leftOfPlan,
  usedShare,
} from "@aqmoney/core/budget/budget.ts";
import type {
  BudgetGroup,
  BudgetLine,
  FinishBudgetPlan,
  groupShape,
} from "@aqmoney/core/budget/budget.ts";
import type { Context } from "./budget-card.tsx";
import { CoverButton, FinishButton } from "./cover-button.tsx";
import { LimitBar } from "./limit-bar.tsx";
import { PlanField } from "./plan-field.tsx";

// The month's budget on a phone (DESIGN.md, Budget), as the iPhone app has it: a category and its subcategories under
// it, each against its own limit, on the page itself. Names, bars and amounts share one column, so the list
// reads straight down. A press opens what can be done with one.

type Side = Pick<Context, "ledger" | "month" | "kind" | "filtered" | "pace">;

/** Of a category's line, or of one that stands for none: repayments, what has no category, all that no limit covers. */
type Line = Pick<BudgetLine, "plan" | "actual" | "inPlan"> &
  Partial<Pick<BudgetLine, "ahead" | "locked" | "row">> & { tag: BudgetLine["tag"] | null };

/** A category, then those of its subcategories that have a limit or took something. */
export function CategoryLines({
  group,
  shape,
  lines,
  canFinish,
  ...side
}: Side & {
  canFinish: boolean;
  group: BudgetGroup;
  shape: ReturnType<typeof groupShape>;
  /** Its subcategories, and its own part where it has one. */
  lines: ReadonlyArray<BudgetLine>;
}) {
  const { ledger, kind } = side;
  // all of it on the category itself: there is nothing to split
  const split = lines.some((line) => line.tag.id !== group.tag.id)
    ? lines.filter((line) => line.locked || line.plan.units > 0 || line.actual.units !== 0)
    : [];
  return (
    <div className={cn("flex flex-col", split.length > 0 && "pb-2")}>
      <PlanLine
        line={group}
        name={group.tag.title}
        icon={<CategoryGlyph tag={group.tag} tagsById={ledger.tagsById} label={group.tag.title} />}
        typed={shape.typed}
        finishPlan={canFinish ? finishGroup(group, kind) : undefined}
        {...side}
      />
      {split.map((line) => {
        const own = line.tag.id === group.tag.id;
        // the plan typed on the category is its own part's too
        const typed = !(own && shape.typed);
        return (
          <PlanLine
            key={line.tag.id}
            line={line}
            name={own ? m.plan_budget_own({ name: line.tag.title }) : line.tag.title}
            typed={typed}
            finishPlan={canFinish && typed ? finishLine(line, group, kind) : undefined}
            {...side}
          />
        );
      })}
    </div>
  );
}

/** One line, whose press opens its limit and its transactions. */
export function PlanLine({
  line,
  name,
  icon,
  typed = false,
  finishPlan,
  ...side
}: Side & {
  line: Line;
  name: string;
  /** Absent on a subcategory, which hangs on the line over it. */
  icon?: React.ReactNode;
  /** The limit is typed on this line; otherwise it is only read. */
  typed?: boolean;
  finishPlan?: FinishBudgetPlan | undefined;
}) {
  const [open, setOpen] = useState(false);
  const { ledger, month, kind, filtered } = side;
  const { tag } = line;
  const currency = ledger.currencyOf(ledger.currency);
  const coverable =
    !filtered &&
    typed &&
    tag !== null &&
    kind === "expense" &&
    line.plan.units > 0 &&
    leftOfPlan(kind, line).over;
  const finishable = !filtered && finishPlan !== undefined && hasFinishWork(finishPlan);
  return (
    <>
      <button
        type="button"
        disabled={tag === null && !finishable}
        className="rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 enabled:active:opacity-60"
        onClick={() => setOpen(true)}
      >
        <LineFace line={line} name={name} icon={icon} {...side} />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>{name}</SheetTitle>
          </SheetHeader>
          <CardLines className="mx-4 mb-[max(--spacing(6),env(safe-area-inset-bottom))]">
            {!filtered && typed && tag && (
              <div className="flex h-12 items-center justify-between gap-4 pr-2 pl-4">
                {kind === "expense" ? m.budget_limit() : m.plan_budget_planned()}
                <span className="w-36">
                  <PlanField
                    plan={line.plan}
                    currency={currency}
                    locked={line.locked === true}
                    row={line.row}
                    month={month}
                    tag={tag.id}
                    kind={kind}
                    user={ledger.user.id}
                    label={m.plan_budget_field({ name })}
                  />
                </span>
              </div>
            )}
            {coverable && (
              <CoverButton
                variant="row"
                size="row"
                raised={[{ line: { tag, row: line.row }, amount: line.inPlan }]}
                month={month}
                user={ledger.user.id}
              >
                {m.budget_cover_line()}
              </CoverButton>
            )}
            {finishable && (
              <FinishButton
                variant="row"
                size="row"
                plan={finishPlan}
                month={month}
                kind={kind}
                user={ledger.user.id}
              >
                {m.budget_finish_line()}
              </FinishButton>
            )}
            {tag && (
              <Button
                variant="row"
                size="row"
                role="link"
                nativeButton={false}
                render={
                  <Link
                    to="/transactions"
                    search={{
                      categories: [tag.id],
                      ...monthToSearch(month, ledger.user.monthStartDay),
                    }}
                  />
                }
              >
                {m.nav_transactions()}
                <Amount value={line.actual} currency={currency} tone="muted" className="ml-auto" />
                <IoChevronForward className="size-4! text-faint" />
              </Button>
            )}
          </CardLines>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** A name and what it came to; against a limit, the bar, what is left of it and what is still to be paid there. */
export function LineFace({
  line,
  name,
  icon,
  opens = false,
  ledger,
  kind,
  filtered,
  pace,
}: Omit<Side, "month"> & {
  line: Line;
  name: string;
  icon?: React.ReactNode;
  /** It leads to a screen of its own. */
  opens?: boolean;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const currency = ledger.currencyOf(ledger.currency);
  const text = (value: Money) =>
    formatMoney({ ...value, units: roundUnits(value.units, 0) }, currency, locale, { format });
  // limits on a part of a category say nothing of the whole: each stands on its own line
  const share = filtered || line.inPlan.units !== line.actual.units ? null : usedShare(line);
  const left = leftOfPlan(kind, line);
  const over = share !== null && left.over && kind === "expense";
  const nested = icon === undefined;
  return (
    <span
      className={cn(
        "flex w-full min-w-0 gap-3.5 [&>svg]:size-5.5 [&>svg]:shrink-0",
        nested ? "py-2 pl-9 text-[0.9375rem]/5" : "py-2.75",
      )}
    >
      {icon}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-1.75">
          {nested && <BranchIcon aria-hidden className="size-3 shrink-0 text-faint" />}
          <span className="truncate">{name}</span>
          {opens && <IoChevronForward aria-hidden className="size-3.5 shrink-0 text-faint" />}
          <Amount
            value={line.actual}
            currency={currency}
            whole
            size="inherit"
            tone={over ? "negative" : line.actual.units === 0 ? "muted" : "plain"}
            className="ml-auto shrink-0"
          />
        </span>
        {share !== null && (
          <>
            <LimitBar share={share} over={over} pace={pace} name={name} thin />
            <span className="flex gap-2.5 type-label font-normal text-muted-foreground tabular-nums">
              <span className={cn("truncate", over && "text-negative")}>
                {over
                  ? m.budget_over_short({
                      left: text({ ...left.value, units: Math.abs(left.value.units) }),
                    })
                  : kind === "income"
                    ? m.budget_to_go_short({ left: text(left.value) })
                    : m.budget_left_short({ left: text(left.value) })}
              </span>
              {line.ahead && line.ahead.units > 0 && (
                <span className="flex items-center gap-1" title={m.plan_still_in_plans()}>
                  <IoCalendar aria-label={m.plan_still_in_plans()} className="size-2.75" />
                  {text(line.ahead)}
                </span>
              )}
              <span className="ml-auto shrink-0">
                {m.budget_of_plan({ plan: text(line.plan) })}
              </span>
            </span>
          </>
        )}
      </span>
    </span>
  );
}
