import { useForm, useStore } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { DotsThreeVerticalIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useMemo, useState } from "react";

import { DatePicker } from "#/components/date-picker.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { Tabs, TabsList, TabsTrigger } from "#/components/ui/tabs.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { localeAtom } from "#/lib/locale.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { dateOf, isoDate } from "#/lib/month.ts";
import {
  useReminderMarkers,
  useReminders,
  useSavePlan,
  type Reminder,
} from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  AccountField,
  CategoryCombobox,
  crossCurrency,
  EDITOR_KINDS,
  kindLabel,
  newValues,
  payeeValue,
  problemMessage,
  toDraft,
  transactionFrom,
  TransactionEditorSheet,
  valuesOf,
  type EditorKind,
  type EditorValues,
} from "#/features/transaction-editor/index.ts";
import {
  deleteReminderChanges,
  REPEATS,
  repeatOf,
  saveReminderChanges,
  transactionOf,
  type Repeat,
} from "#/lib/schedule.ts";

// The plan editor (DESIGN.md, Plans): what a planned operation is, as the transaction editor has it
// (kind, amount, account, category, payee, comment), and when: the first date and how often. Saving
// writes the plan and its operations a year ahead; deleting ends it (see schedule.ts). Both reach every
// operation the plan still has ahead, so an existing one that repeats is called a series, and says so.
// It opens where a transaction's editor does: a pane beside the agenda on wide screens, a sheet
// below that.

const repeatNames: Record<Repeat, () => string> = {
  once: m.plan_repeat_once,
  day: m.plan_repeat_day,
  week: m.plan_repeat_week,
  month: m.plan_repeat_month,
  year: m.plan_repeat_year,
};

interface PlanValues extends EditorValues {
  readonly repeat: Repeat;
  /** The payee as typed. */
  readonly payeeText: string;
}

export function PlanEditor({
  ledger,
  id,
  onClose,
}: {
  ledger: Ledger;
  /** A reminder id, or `new`. */
  id: string;
  onClose: () => void;
}) {
  const wide = useMediaQuery("(min-width: 1280px)");
  const reminders = useReminders().data;
  const markers = useReminderMarkers().data;
  if (reminders === undefined || markers === undefined) return null;
  const original = reminders.find((r) => r.id === id);
  // a plan that is gone (deleted elsewhere) or a bad link opens a new one
  const form = <PlanForm ledger={ledger} original={original} markers={markers} onClose={onClose} />;
  if (wide) return <Card className="w-pane shrink-0 gap-0 py-0">{form}</Card>;
  return <TransactionEditorSheet onClose={onClose}>{form}</TransactionEditorSheet>;
}

function PlanForm({
  ledger,
  original,
  markers,
  onClose,
}: {
  ledger: Ledger;
  original: Reminder | undefined;
  markers: NonNullable<ReturnType<typeof useReminderMarkers>["data"]>;
  onClose: () => void;
}) {
  const locale = useSelector(localeAtom);
  const save = useSavePlan();
  const [confirming, setConfirming] = useState(false);
  const today = isoDate(new Date());
  const series = original !== undefined && repeatOf(original) !== "once";

  const initial = useMemo((): PlanValues => {
    if (!original) return { ...newValues(ledger, undefined), repeat: "month", payeeText: "" };
    const merchant =
      original.merchant === null ? undefined : ledger.merchantsById.get(original.merchant);
    return {
      ...valuesOf(transactionOf(original, original.startDate), ledger, locale),
      repeat: repeatOf(original),
      payeeText: merchant?.title ?? original.payee ?? "",
    };
    // the editor is keyed by what it opened; later data changes must not reset the form
  }, []);

  // the payee as typed; a known merchant's name keeps the merchant
  const withPayee = (values: PlanValues): EditorValues => {
    const text = values.payeeText.trim();
    const merchant =
      original?.merchant != null && ledger.merchantsById.get(original.merchant)?.title === text
        ? original.merchant
        : null;
    return {
      ...values,
      payee: merchant ? payeeValue.merchant(merchant) : text ? payeeValue.text(text) : "",
    };
  };

  const fail = (title: string) =>
    toast.add({ title, description: m.editor_undone(), type: "error" });

  const form = useForm({
    defaultValues: initial,
    validators: {
      onSubmit: ({ value }) => {
        const result = toDraft(withPayee(value), ledger);
        return result.ok
          ? undefined
          : { fields: { [result.field]: problemMessage(result.problem) } };
      },
    },
    onSubmit: ({ value }) => {
      const result = toDraft(withPayee(value), ledger);
      if (!result.ok) return;
      const legs = transactionFrom(result.draft, undefined, ledger.user.id);
      const same = original !== undefined && repeatOf(original) === value.repeat;
      const once = value.repeat === "once";
      const reminder: Reminder = {
        ...original,
        id: original?.id ?? crypto.randomUUID(),
        user: ledger.user.id,
        changed: 0,
        notify: original?.notify ?? true,
        incomeAccount: legs.incomeAccount ?? "",
        outcomeAccount: legs.outcomeAccount ?? "",
        incomeInstrument: legs.incomeInstrument,
        outcomeInstrument: legs.outcomeInstrument,
        income: legs.income,
        outcome: legs.outcome,
        tag: legs.tag,
        merchant: legs.merchant,
        payee: legs.payee,
        comment: legs.comment,
        interval: once ? null : value.repeat,
        step: once ? 0 : same ? (original.step ?? 1) : 1,
        points: same ? (original.points ?? [0]) : [0],
        startDate: value.date,
        endDate: once
          ? value.date
          : original?.endDate != null && original.endDate >= value.date && same
            ? original.endDate
            : null,
      };
      save.mutate(saveReminderChanges(reminder, markers, today), {
        onError: () => fail(m.editor_save_failed()),
      });
      onClose();
    },
  });

  const values = useStore(form.store, (state) => state.values);
  const kind = values.kind;
  const accounts = ledger.accounts.filter((a) => kind === "transfer" || a.type !== "debt");
  useHotkey(shortcuts.close, onClose);
  // switching between expense and income keeps only the categories that side lists: a plan is
  // never a refund, an income in an expense category
  const changeKind = (next: EditorKind) => {
    form.setFieldValue("kind", next);
    if (next === "expense" || next === "income")
      form.setFieldValue(
        "categories",
        values.categories.filter((id) => {
          const tag = ledger.tagsById.get(id);
          return tag !== undefined && (next === "income" ? tag.showIncome : tag.showOutcome);
        }),
      );
  };
  const errorOf = (field: { state: { meta: { errors: unknown[] } } }) =>
    field.state.meta.errors.find((e): e is string => typeof e === "string");

  return (
    <>
      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <div className="flex items-center gap-1 px-6 pt-5 pb-2 max-sm:px-4">
          <h2 className="mr-auto min-w-0 truncate type-title">
            {series ? m.plan_edit_series() : original ? m.plan_edit_title() : m.plan_new_title()}
          </h2>
          {original && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon-sm"
                    aria-label={m.editor_more()}
                  />
                }
              >
                <DotsThreeVerticalIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto">
                <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
                  <TrashIcon />
                  {series ? m.plan_delete_series() : m.editor_delete()}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-sm"
                  aria-label={m.close()}
                  onClick={onClose}
                />
              }
            >
              <XIcon />
            </TooltipTrigger>
            <TooltipContent>{m.close()}</TooltipContent>
          </Tooltip>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-3 max-sm:px-4">
          <FieldGroup className="gap-4">
            {series && (
              <p className="type-label text-muted-foreground">{m.plan_series_description()}</p>
            )}
            <form.Field name="kind">
              {(field) => (
                <Tabs
                  value={field.state.value}
                  onValueChange={(next: EditorKind) =>
                    next !== field.state.value && changeKind(next)
                  }
                >
                  <TabsList aria-label={m.editor_kind()} className="w-full">
                    {EDITOR_KINDS.map((option) => (
                      <TabsTrigger key={option} value={option} className="flex-1">
                        {kindLabel[option]()}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              )}
            </form.Field>

            <form.Field name="amount">
              {(field) => (
                <Field data-invalid={errorOf(field) ? true : undefined}>
                  <FieldLabel htmlFor="plan-amount">{m.editor_amount()}</FieldLabel>
                  <Input
                    id="plan-amount"
                    inputMode="decimal"
                    autoComplete="off"
                    autoFocus={!original}
                    placeholder="0"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={errorOf(field) ? true : undefined}
                  />
                  <FieldError>{errorOf(field)}</FieldError>
                </Field>
              )}
            </form.Field>

            {kind === "transfer" ? (
              <>
                <form.Field name="from">
                  {(field) => (
                    <AccountField
                      id="plan-from"
                      label={m.editor_from()}
                      accounts={accounts}
                      value={field.state.value}
                      onChange={field.handleChange}
                      error={errorOf(field)}
                    />
                  )}
                </form.Field>
                <form.Field name="to">
                  {(field) => (
                    <AccountField
                      id="plan-to"
                      label={m.editor_to()}
                      accounts={accounts}
                      value={field.state.value}
                      onChange={field.handleChange}
                      error={errorOf(field)}
                    />
                  )}
                </form.Field>
                {crossCurrency(values, ledger) && (
                  <form.Field name="received">
                    {(field) => (
                      <Field data-invalid={errorOf(field) ? true : undefined}>
                        <FieldLabel htmlFor="plan-received">
                          {m.editor_received({
                            currency: ledger.currencyOf(
                              ledger.accountsById.get(values.to)?.instrument ?? 0,
                            ).shortTitle,
                          })}
                        </FieldLabel>
                        <Input
                          id="plan-received"
                          inputMode="decimal"
                          autoComplete="off"
                          value={field.state.value}
                          onChange={(event) => field.handleChange(event.target.value)}
                          aria-invalid={errorOf(field) ? true : undefined}
                        />
                        <FieldError>{errorOf(field)}</FieldError>
                      </Field>
                    )}
                  </form.Field>
                )}
              </>
            ) : (
              <>
                <form.Field name="account">
                  {(field) => (
                    <AccountField
                      id="plan-account"
                      label={m.editor_account()}
                      accounts={accounts}
                      value={field.state.value}
                      onChange={field.handleChange}
                      error={errorOf(field)}
                    />
                  )}
                </form.Field>
                <form.Field name="categories">
                  {(field) => (
                    <Field>
                      <FieldLabel htmlFor="plan-category">{m.editor_category()}</FieldLabel>
                      {/* the plan's category is its first tag; any others stay as they are */}
                      <CategoryCombobox
                        id="plan-category"
                        ledger={ledger}
                        income={kind === "income"}
                        value={field.state.value[0] ?? ""}
                        onValueChange={(next) => {
                          const rest = field.state.value.slice(1).filter((id) => id !== next);
                          field.handleChange(next ? [next, ...rest] : rest);
                        }}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="payeeText">
                  {(field) => (
                    <Field>
                      <FieldLabel htmlFor="plan-payee">{m.editor_payee()}</FieldLabel>
                      <Input
                        id="plan-payee"
                        autoComplete="off"
                        placeholder={m.editor_payee_placeholder()}
                        value={field.state.value}
                        onChange={(event) => field.handleChange(event.target.value)}
                      />
                    </Field>
                  )}
                </form.Field>
              </>
            )}

            <div className="grid grid-cols-2 gap-3">
              <form.Field name="repeat">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="plan-repeat">{m.plan_repeat()}</FieldLabel>
                    <Select
                      items={REPEATS.map((r) => ({ value: r, label: repeatNames[r]() }))}
                      value={field.state.value}
                      onValueChange={(next: Repeat | null) => next && field.handleChange(next)}
                    >
                      <SelectTrigger id="plan-repeat" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {REPEATS.map((r) => (
                            <SelectItem key={r} value={r}>
                              {repeatNames[r]()}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </form.Field>
              <form.Field name="date">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="plan-date">
                      {values.repeat === "once" ? m.editor_date() : m.plan_start()}
                    </FieldLabel>
                    <DatePicker
                      id="plan-date"
                      value={dateOf(field.state.value)}
                      onValueChange={(date) => field.handleChange(isoDate(date))}
                    />
                  </Field>
                )}
              </form.Field>
            </div>

            <form.Field name="comment">
              {(field) => (
                <Field>
                  <FieldLabel htmlFor="plan-comment">{m.editor_comment()}</FieldLabel>
                  <Input
                    id="plan-comment"
                    autoComplete="off"
                    placeholder={m.editor_comment_placeholder()}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                </Field>
              )}
            </form.Field>
          </FieldGroup>
        </div>

        <div className="px-6 pt-3 pb-5 max-sm:px-4 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button type="submit" className="w-full">
            {m.editor_save()}
          </Button>
        </div>
      </form>
      {original && (
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {series ? m.plan_delete_series_title() : m.plan_delete_title()}
              </AlertDialogTitle>
              <AlertDialogDescription>{m.plan_delete_description()}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  save.mutate(deleteReminderChanges(original, markers, today), {
                    onError: () => fail(m.editor_delete_failed()),
                  });
                  onClose();
                }}
              >
                {m.editor_delete()}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
