import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { Input } from "#/components/ui/input.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { amountInputText, evaluateAmount, formatMoney } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { useSaveBudget } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import type { Budget } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { budgetRow } from "@aqmoney/core/budget/budget.ts";

// A category's plan for a month, typed in place (DESIGN.md, Budget): saved on Enter or on leaving
// the field. A typed plan shows as typed; an unlocked one (the month's planned operations) is the
// placeholder, and an empty field goes back to it. Budget's rows and the year's cells both use it.
// It fills its column. In a budget row it grows past it, to the left, for an amount that is longer;
// the year's table sizes its columns to theirs.

export function PlanField({
  plan,
  currency,
  locked,
  row,
  month,
  tag,
  kind,
  user,
  label,
}: {
  plan: Money;
  /** In a budget row, whose figures are written with it; the year's cells are bare numbers. */
  currency?: CurrencyInfo;
  locked: boolean;
  /** The stored row, to keep its other side. */
  row: Budget | undefined;
  month: Month;
  tag: string;
  kind: BreakdownKind;
  user: number;
  label: string;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const save = useSaveBudget();
  const shown = locked ? amountInputText(plan.units, locale) : "";
  const [text, setText] = useState(shown);
  const [editing, setEditing] = useState(false);
  const written = currency
    ? formatMoney(plan, currency, locale, { format })
    : amountInputText(plan.units, locale);
  const placeholder = locked
    ? undefined
    : currency && plan.units === 0
      ? kind === "expense"
        ? m.plan_budget_set_limit()
        : m.plan_budget_set_plan()
      : written;
  const value = editing ? text : locked ? written : "";

  const commit = () => {
    setEditing(false);
    const trimmed = text.trim();
    if (trimmed === shown) {
      return;
    }
    const units = trimmed === "" ? null : evaluateAmount(trimmed);
    if (trimmed !== "" && (units === null || units < 0)) {
      setText(shown);
      return;
    }
    save.mutate(budgetRow({ month, tag, kind, amount: units }, row, user), {
      onError: () =>
        toast.add({
          title: m.editor_save_failed(),
          description: m.editor_undone(),
          type: "error",
        }),
    });
  };

  return (
    // Enter saves (the field's own submit); leaving the field saves too
    <form
      className="w-full shrink-0 max-sm:type-label max-sm:font-normal"
      // a digit is 1ch in tabular numerals; the rest is the field's padding and border
      style={
        currency && {
          minWidth: `calc(${Math.max(3, value.length, placeholder?.length ?? 0)}ch + 1rem + 2px)`,
        }
      }
      onSubmit={(event) => {
        event.preventDefault();
        event.currentTarget.querySelector("input")?.blur();
      }}
    >
      <Input
        variant="figure"
        aria-label={label}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onFocus={() => {
          setText(shown);
          setEditing(true);
        }}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
      />
    </form>
  );
}
