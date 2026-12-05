import { useForm, useStore } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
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
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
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
import type { Ledger } from "#/hooks/use-ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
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
} from "../-lib/schedule.ts";

// The plan editor (DESIGN.md, Planned operations): what a planned operation is, as the transaction editor has it
// (kind, amount, account, category, payee, comment), and when: the first date and how often. Saving
// writes the plan and its operations a year ahead; deleting ends it (see schedule.ts).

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
  const reminders = useReminders().data;
  const markers = useReminderMarkers().data;
  if (reminders === undefined || markers === undefined) return null;
  const original = reminders.find((r) => r.id === id);
  // a plan that is gone (deleted elsewhere) or a bad link opens a new one
  return <PlanForm ledger={ledger} original={original} markers={markers} onClose={onClose} />;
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
  const errorOf = (field: { state: { meta: { errors: unknown[] } } }) =>
    field.state.meta.errors.find((e): e is string => typeof e === "string");

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{original ? m.plan_edit_title() : m.plan_new_title()}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <FieldGroup className="gap-4">
            <form.Field name="kind">
              {(field) => (
                <Tabs
                  value={field.state.value}
                  onValueChange={(next: EditorKind) => field.handleChange(next)}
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

          <DialogFooter>
            {original && (
              <Button
                type="button"
                variant="destructive"
                className="sm:mr-auto"
                onClick={() => setConfirming(true)}
              >
                {m.editor_delete()}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>
              {m.cancel()}
            </Button>
            <Button type="submit">{m.editor_save()}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {original && (
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{m.plan_delete_title()}</AlertDialogTitle>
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
    </Dialog>
  );
}
