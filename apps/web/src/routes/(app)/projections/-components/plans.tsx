import { useForm } from "@tanstack/react-form";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { IoAdd, IoArrowDown, IoArrowUp, IoTrash } from "react-icons/io5";

import {
  EditorSheet,
  EditorSheetBody,
  EditorSheetFooter,
  EditorSheetHeader,
} from "#/components/editor-sheet.tsx";
import { Gone } from "#/components/gone.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { AmountInput } from "#/components/money/amount-input.tsx";
import { MonthPicker } from "#/components/month-picker.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Field, FieldError, FieldGroup, FieldLabel, FieldTitle } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatMonthInText } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { amountInputText, evaluateAmount, negate } from "@aqmoney/core/lib/money.ts";
import type { InstrumentId } from "@aqmoney/core/lib/money.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { shiftMonth } from "@aqmoney/core/lib/month.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { LoanEnd, Plan } from "@aqmoney/core/projections/projection.ts";
import { loanRepaid, planWhen, savePlans } from "@aqmoney/core/projections/use-projection.ts";

// What if (DESIGN.md, Projections): the events the reader expects or wonders about, each on a switch, so
// the chart above answers "with it and without it". A loan that ends inside the projection is offered
// ready-made. They are kept on this device only.

export function Plans({
  plans,
  offered,
  open,
  onOpen,
  ledger,
  now,
  hidden,
}: {
  plans: ReadonlyArray<Plan>;
  /** Loans whose end can be put in with one press. */
  offered: ReadonlyArray<LoanEnd>;
  /** The plan in the editor: its id, or `new`. */
  open: string | undefined;
  onOpen: (id: string | undefined) => void;
  ledger: Ledger;
  now: Month;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const edited = plans.find((p) => p.id === open);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.projection_plans()}</CardTitle>
        <CardAction>
          <Button variant="secondary" size="sm" onClick={() => onOpen("new")}>
            <IoAdd data-icon="inline-start" />
            {m.projection_plan_add()}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {plans.length + offered.length === 0 && (
          <p className="text-muted-foreground">{m.projection_plans_about()}</p>
        )}
        {plans.length > 0 && (
          <ul className="list-bleed">
            {plans.map((plan) => (
              <li key={plan.id} className="flex items-center gap-2 pr-3">
                <Row
                  dimmed={!plan.on}
                  className="min-w-0 flex-1"
                  render={<button type="button" onClick={() => onOpen(plan.id)} />}
                >
                  <PlanChip plan={plan} />
                  <RowContent>
                    <RowTitle>{plan.name}</RowTitle>
                    <RowDescription>{planWhen(plan, now, locale)}</RowDescription>
                  </RowContent>
                  <RowTrailing>
                    <Amount
                      value={plan.amount}
                      currency={ledger.currencyOf(plan.amount.instrument)}
                      tone={hidden || plan.amount.units < 0 ? "plain" : "income"}
                      hidden={hidden}
                    />
                  </RowTrailing>
                </Row>
                <Switch
                  aria-label={m.projection_plan_count({ name: plan.name })}
                  checked={plan.on}
                  onCheckedChange={(on) =>
                    savePlans(plans.map((p) => (p.id === plan.id ? { ...p, on } : p)))
                  }
                />
              </li>
            ))}
          </ul>
        )}
        {offered.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {offered.map(loanRepaid).map((plan) => (
              <Button
                key={plan.id}
                variant="outline"
                size="sm"
                onClick={() => savePlans([...plans, plan])}
              >
                <IoAdd data-icon="inline-start" />
                {plan.name}, {formatMonthInText(plan.month, locale)}
              </Button>
            ))}
          </div>
        )}
      </CardContent>
      {open === "new" || edited ? (
        <EditorSheet onClose={() => onOpen(undefined)}>
          <PlanForm
            key={open}
            plan={edited}
            instrument={ledger.currency}
            ledger={ledger}
            now={now}
            onSave={(plan) =>
              savePlans(edited ? plans.map((p) => (p.id === plan.id ? plan : p)) : [...plans, plan])
            }
            onDelete={() => savePlans(plans.filter((p) => p.id !== edited?.id))}
            onClose={() => onOpen(undefined)}
          />
        </EditorSheet>
      ) : (
        // an old link, or a plan deleted in another tab
        open !== undefined && <Gone onClose={() => onOpen(undefined)} />
      )}
    </Card>
  );
}

function PlanChip({ plan }: { plan: Plan }) {
  return (
    <IconChip tone={plan.amount.units < 0 ? "neutral" : "income"}>
      {plan.amount.units < 0 ? <IoArrowUp /> : <IoArrowDown />}
    </IconChip>
  );
}

const DIRECTIONS = ["out", "in"] as const;
const REPEATS = ["once", "month"] as const;

function PlanForm({
  plan,
  instrument,
  ledger,
  now,
  onSave,
  onDelete,
  onClose,
}: {
  /** None for a new one. */
  plan: Plan | undefined;
  /** The currency a new one is typed in. */
  instrument: InstrumentId;
  ledger: Ledger;
  now: Month;
  onSave: (plan: Plan) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const locale = useSelector(localeAtom);
  const caps = useShortcutCaps();
  const [initial] = useState(() => {
    const direction: (typeof DIRECTIONS)[number] = plan && plan.amount.units > 0 ? "in" : "out";
    return {
      direction,
      amount: plan ? amountInputText(Math.abs(plan.amount.units), locale) : "",
      name: plan?.name ?? "",
      repeat: plan?.repeat ?? "once",
      month: plan?.month ?? shiftMonth(now, 3),
    };
  });
  const amountIn = plan?.amount.instrument ?? instrument;
  const form = useForm({
    defaultValues: initial,
    onSubmit: ({ value }) => {
      const units = evaluateAmount(value.amount) ?? 0;
      const amount = { units, instrument: amountIn };
      onSave({
        id: plan?.id ?? crypto.randomUUID(),
        name: value.name.trim(),
        amount: value.direction === "in" ? amount : negate(amount),
        month: value.month,
        repeat: value.repeat,
        on: plan?.on ?? true,
      });
      onClose();
    },
  });
  useHotkey(shortcuts.save, () => void form.handleSubmit());
  const title = plan ? m.projection_plan_edit() : m.projection_plan_new();

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      aria-label={title}
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <EditorSheetHeader onClose={onClose}>{title}</EditorSheetHeader>
      <EditorSheetBody>
        <FieldGroup className="gap-5">
          <form.Field name="direction">
            {(field) => (
              <SegmentedControl
                aria-label={m.projection_plan_direction()}
                values={DIRECTIONS}
                value={field.state.value}
                onValueChange={field.handleChange}
                className="w-full"
              >
                <ToggleGroupItem value="out">{m.projection_plan_out()}</ToggleGroupItem>
                <ToggleGroupItem value="in">{m.projection_plan_in()}</ToggleGroupItem>
              </SegmentedControl>
            )}
          </form.Field>
          <form.Field
            name="amount"
            validators={{
              onSubmit: ({ value }) => {
                const units = evaluateAmount(value);
                return units === null
                  ? m.editor_problem_amount_invalid()
                  : units <= 0
                    ? m.editor_problem_amount_not_positive()
                    : undefined;
              },
            }}
          >
            {(field) => {
              const error = field.state.meta.errors.find((e) => typeof e === "string");
              return (
                <Field data-invalid={error ? true : undefined}>
                  <AmountInput
                    aria-label={m.editor_amount()}
                    currency={ledger.currencyOf(amountIn).shortTitle}
                    placeholder="0"
                    autoFocus={!plan}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                  />
                  {error && <FieldError className="text-center">{error}</FieldError>}
                </Field>
              );
            }}
          </form.Field>
          <form.Field
            name="name"
            validators={{
              onSubmit: ({ value }) => (value.trim() ? undefined : m.name_required()),
            }}
          >
            {(field) => {
              const error = field.state.meta.errors.find((e) => typeof e === "string");
              return (
                <Field data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor="projection-plan-name">{m.name_label()}</FieldLabel>
                  <Input
                    id="projection-plan-name"
                    autoComplete="off"
                    placeholder={m.projection_plan_name_hint()}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                  />
                  {error && <FieldError>{error}</FieldError>}
                </Field>
              );
            }}
          </form.Field>
          <form.Field name="repeat">
            {(field) => (
              <Field>
                <FieldTitle>{m.plan_repeat()}</FieldTitle>
                <SegmentedControl
                  aria-label={m.plan_repeat()}
                  values={REPEATS}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                  className="w-full"
                >
                  <ToggleGroupItem value="once">{m.plan_repeat_once()}</ToggleGroupItem>
                  <ToggleGroupItem value="month">{m.plan_repeat_month()}</ToggleGroupItem>
                </SegmentedControl>
              </Field>
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.repeat}>
            {(repeat) => (
              <form.Field name="month">
                {(field) => (
                  <Field>
                    <FieldTitle>
                      {repeat === "once" ? m.projection_plan_month() : m.projection_plan_from()}
                    </FieldTitle>
                    <MonthPicker
                      month={field.state.value}
                      first={now}
                      onMonthChange={field.handleChange}
                      className="w-full"
                    />
                  </Field>
                )}
              </form.Field>
            )}
          </form.Subscribe>
        </FieldGroup>
      </EditorSheetBody>
      <EditorSheetFooter>
        {plan && (
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              onDelete();
              onClose();
            }}
          >
            <IoTrash data-icon="inline-start" />
            {m.editor_delete()}
          </Button>
        )}
        <Button type="submit" className="ml-auto">
          {m.editor_save()}
          <ShortcutKeys keys={caps(shortcuts.save)} />
        </Button>
      </EditorSheetFooter>
    </form>
  );
}
