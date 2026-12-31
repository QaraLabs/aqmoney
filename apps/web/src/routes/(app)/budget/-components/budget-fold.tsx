import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useState } from "react";
import { IoChevronDown, IoChevronForward } from "react-icons/io5";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney } from "@aqmoney/core/lib/money.ts";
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

// A category of the month's budget on a phone (DESIGN.md, Budget): what is left of its limit leads, as
// that is what a limit is looked at for, over a bar as wide as the screen. A press opens what it
// took by subcategory, each with its limit to type.

export function BudgetFold({
  group,
  shape,
  lines,
  ledger,
  month,
  kind,
  filtered,
  canFinish,
  pace,
}: Context & {
  group: BudgetGroup;
  shape: ReturnType<typeof groupShape>;
  /** Its subcategories, and its own part where it has one. */
  lines: ReadonlyArray<BudgetLine>;
}) {
  // until the reader folds it: open where folding would hide a limit or something overspent
  const [open, setOpen] = useState<boolean | null>(null);
  // the limit is the whole category's, or each subcategory has its own
  const whole = shape.typed || lines.length === 0;
  // limits on some of its subcategories are read against what was counted in those
  const share = filtered ? null : usedShare(group);
  const context = { ledger, month, kind, filtered };
  return (
    <Collapsible open={open ?? shape.open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="group/fold flex w-full rounded-lg py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <BudgetFace
          line={group}
          name={group.tag.title}
          icon={
            <IconChip color={categoryColor(group.tag, ledger.tagsById)}>
              <CategoryGlyph tag={group.tag} tagsById={ledger.tagsById} label={group.tag.title} />
            </IconChip>
          }
          kind={kind}
          share={share}
          pace={pace}
          ledger={ledger}
          opens="fold"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col pb-3 pl-14">
        {whole && (
          <FoldLine
            line={group}
            name={group.tag.title}
            typed
            finishPlan={canFinish ? finishGroup(group, kind) : undefined}
            {...context}
          />
        )}
        {lines.map((line) => {
          const own = line.tag.id === group.tag.id;
          const lineTyped = !(own && shape.typed);
          return (
            <FoldLine
              key={line.tag.id}
              line={line}
              name={own ? m.plan_budget_own({ name: line.tag.title }) : line.tag.title}
              typed={lineTyped}
              finishPlan={canFinish && lineTyped ? finishLine(line, group, kind) : undefined}
              {...context}
            />
          );
        })}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** A line's face: the name and what is left, the bar, and what was counted of the limit. */
export function BudgetFace({
  line,
  name,
  icon,
  kind,
  share,
  pace,
  ledger,
  opens,
}: {
  line: Pick<BudgetLine, "plan" | "actual" | "inPlan">;
  name: string;
  icon?: React.ReactNode;
  kind: BreakdownKind;
  /** Of the limit; null without one, or where it covers only a part. */
  share: number | null;
  pace: number | undefined;
  ledger: Ledger;
  /** What a press does, for the caret after the name: down where it folds, forward to a screen. */
  opens?: "fold" | "page";
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const currency = ledger.currencyOf(ledger.currency);
  const left = leftOfPlan(kind, line);
  const over = share !== null && left.over && kind === "expense";
  const text = (value: BudgetLine["plan"]) => formatMoney(value, currency, locale, { format });
  return (
    <span className="flex w-full min-w-0 items-center gap-4">
      {icon ?? <span className="size-chip shrink-0" />}
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-center gap-1.5">
          <span className="truncate">{name}</span>
          {opens === "fold" && (
            <IoChevronDown
              aria-hidden
              className="size-3.5 shrink-0 text-faint transition-transform duration-150 group-aria-expanded/fold:rotate-180 motion-reduce:transition-none"
            />
          )}
          {opens === "page" && (
            <IoChevronForward aria-hidden className="size-3.5 shrink-0 text-faint" />
          )}
          <Amount
            value={share === null ? line.actual : left.value}
            currency={currency}
            tone={
              share === null
                ? line.actual.units === 0
                  ? "muted"
                  : "plain"
                : over
                  ? "negative"
                  : left.over
                    ? "income"
                    : "plain"
            }
            className="ml-auto shrink-0"
          />
        </span>
        {share !== null && (
          <>
            <LimitBar share={share} over={over} pace={pace} name={name} />
            <span className="flex justify-between gap-3 type-label font-normal text-muted-foreground tabular-nums">
              <span className="truncate">{`${text(line.inPlan)} / ${text(line.plan)}`}</span>
              <span className={cn("shrink-0", over && "text-negative")}>
                {over
                  ? formatPercent(share, locale)
                  : kind === "expense"
                    ? m.plan_budget_left()
                    : m.plan_budget_to_go()}
              </span>
            </span>
          </>
        )}
      </span>
    </span>
  );
}

function FoldLine({
  line,
  name,
  typed,
  finishPlan,
  ledger,
  month,
  kind,
  filtered,
}: Pick<Context, "ledger" | "month" | "kind" | "filtered"> & {
  line: BudgetLine;
  name: string;
  typed: boolean;
  finishPlan?: FinishBudgetPlan | undefined;
}) {
  const currency = ledger.currencyOf(ledger.currency);
  const over = kind === "expense" && line.plan.units > 0 && leftOfPlan(kind, line).over;
  const coverable = !filtered && typed && over;
  const finishable = !filtered && typed && finishPlan !== undefined && hasFinishWork(finishPlan);
  return (
    <div
      className={cn(
        "grid min-h-11 items-center gap-x-2",
        filtered ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,1fr)_auto_5.75rem]",
      )}
    >
      <Link
        to="/transactions"
        search={{ categories: [line.tag.id], ...monthToSearch(month, ledger.user.monthStartDay) }}
        className="flex min-h-11 min-w-0 items-center rounded-md text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="line-clamp-2 leading-5 wrap-break-word">{name}</span>
      </Link>
      <Amount
        value={line.actual}
        currency={currency}
        tone={line.actual.units === 0 ? "muted" : "plain"}
      />
      {!filtered && typed && (
        <PlanField
          plan={line.plan}
          currency={currency}
          locked={line.locked}
          row={line.row}
          month={month}
          tag={line.tag.id}
          kind={kind}
          user={ledger.user.id}
          label={m.plan_budget_field({ name })}
        />
      )}
      {(coverable || finishable) && (
        <span className="col-span-full -mr-2.5 flex items-center justify-end gap-1">
          {coverable && (
            <CoverButton
              raised={[{ line, amount: line.inPlan }]}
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
