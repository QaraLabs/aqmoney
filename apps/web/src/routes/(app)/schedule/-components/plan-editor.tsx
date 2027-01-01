import { useForm, useStore } from "@tanstack/react-form";
import { useHotkey } from "@tanstack/react-hotkeys";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { IoClose, IoEllipsisVertical, IoPlaySkipForward, IoRepeat, IoTrash } from "react-icons/io5";
import { useState } from "react";

import { DatePicker } from "#/components/date-picker.tsx";
import { Gone } from "#/components/gone.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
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
import { Pane } from "#/components/page.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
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
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { dateOf, isoDate } from "@aqmoney/core/lib/month.ts";
import {
  useReminderMarkers,
  useReminders,
  useSavePlan,
} from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Reminder, ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { useTransaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { payeeOf } from "@aqmoney/core/lib/breakdown.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import {
  AccountField,
  optionsOf,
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
  useDefaultAccounts,
  valuesOf,
} from "#/features/transaction-editor/index.ts";
import type { EditorKind, EditorValues } from "#/features/transaction-editor/index.ts";
import {
  deleteReminderChanges,
  REPEATS,
  repeatOf,
  restoreMarkerChanges,
  planTransaction,
  saveMarkerChanges,
  saveReminderChanges,
  skipMarkerChanges,
  transactionOf,
} from "@aqmoney/core/lib/schedule.ts";
import type { Repeat } from "@aqmoney/core/lib/schedule.ts";

// The plan editor (DESIGN.md, Schedule): what a planned operation is, as the transaction editor has it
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

/** Skips a single planned occurrence and offers Undo in the toast. */
export function useSkipOccurrence() {
  const save = useSavePlan();
  return {
    isPending: save.isPending,
    skip: (marker: ReminderMarker) =>
      void save.mutateAsync(skipMarkerChanges(marker)).then(
        () => {
          const shown = toast.add({
            title: m.plan_skipped(),
            type: "success",
            timeout: 10_000,
            actionProps: {
              children: m.undo(),
              onClick: () => {
                toast.close(shown);
                save.mutateAsync(restoreMarkerChanges(marker)).catch(() =>
                  toast.add({
                    title: m.editor_save_failed(),
                    description: m.editor_undone(),
                    type: "error",
                  }),
                );
              },
            },
          });
        },
        () =>
          toast.add({
            title: m.editor_save_failed(),
            description: m.editor_undone(),
            type: "error",
          }),
      ),
  };
}

export function PlanEditor({
  ledger,
  id,
  copy,
  yearly,
  firstDay,
  onClose,
}: {
  ledger: Ledger;
  /** A reminder id, or `new`. */
  id: string;
  copy: string | undefined;
  /** The copy repeats every year, not every month. */
  yearly: boolean | undefined;
  firstDay: string | undefined;
  onClose: () => void;
}) {
  const source = useTransaction(id === "new" ? copy : undefined);
  const wide = useMediaQuery("(min-width: 1280px)");
  const reminders = useReminders().data;
  const markers = useReminderMarkers().data;
  const defaults = useDefaultAccounts(ledger);
  if (
    reminders === undefined ||
    markers === undefined ||
    defaults === undefined ||
    (copy && id === "new" && source.isPending)
  ) {
    return null;
  }
  const original = reminders.find((r) => r.id === id);
  // a plan that is gone (deleted elsewhere) or a bad link opens a new one
  const form = (
    <PlanForm
      ledger={ledger}
      original={original}
      defaults={defaults}
      copy={
        source.data && !source.data.deleted && firstDay
          ? { ...source.data, date: firstDay }
          : undefined
      }
      yearly={yearly}
      markers={markers}
      onClose={onClose}
    />
  );
  if (wide) {
    return <Pane>{form}</Pane>;
  }
  return <TransactionEditorSheet onClose={onClose}>{form}</TransactionEditorSheet>;
}

/**
 * Edits a single planned occurrence (a reminder marker) without touching the rest of its series:
 * changing its date moves only this occurrence and keeps the vacated slot skipped; skipping removes
 * only this occurrence, with Undo.
 */
export function OccurrenceEditor({
  ledger,
  marker,
  onClose,
}: {
  ledger: Ledger;
  /** None once it is recorded or skipped, here or on another device. */
  marker: ReminderMarker | undefined;
  onClose: () => void;
}) {
  const wide = useMediaQuery("(min-width: 1280px)");
  const reminders = useReminders().data;
  const markers = useReminderMarkers().data;
  if (marker === undefined) {
    return <Gone onClose={onClose} />;
  }
  if (reminders === undefined || markers === undefined) {
    return null;
  }
  const original = reminders.find((r) => r.id === marker.reminder);
  const form = (
    <PlanForm
      ledger={ledger}
      original={original}
      occurrence={marker}
      markers={markers}
      onClose={onClose}
    />
  );
  if (wide) {
    return <Pane>{form}</Pane>;
  }
  return <TransactionEditorSheet onClose={onClose}>{form}</TransactionEditorSheet>;
}

const fail = (title: string) => toast.add({ title, description: m.editor_undone(), type: "error" });

const errorOf = (field: { state: { meta: { errors: Array<unknown> } } }) =>
  field.state.meta.errors.find((e): e is string => typeof e === "string");

function PlanForm({
  ledger,
  copy,
  yearly,
  original,
  defaults,
  occurrence,
  markers,
  onClose,
}: {
  ledger: Ledger;
  original: Reminder | undefined;
  copy?: Transaction | undefined;
  yearly?: boolean | undefined;
  /** The accounts a new plan starts on, the first that can be used. */
  defaults?: ReadonlyArray<string>;
  /** When set, edits only this single occurrence instead of the whole series. */
  occurrence?: ReminderMarker;
  markers: NonNullable<ReturnType<typeof useReminderMarkers>["data"]>;
  onClose: () => void;
}) {
  const locale = useSelector(localeAtom);
  const caps = useShortcutCaps();
  const save = useSavePlan();
  const { skip, isPending: skipping } = useSkipOccurrence();
  const [confirming, setConfirming] = useState(false);
  const today = useToday();
  const series = original !== undefined && repeatOf(original) !== "once";
  const editingOccurrence = occurrence !== undefined;

  // what it opened with; later data changes must not reset the form, which is keyed by what it opened
  const [initial] = useState((): PlanValues => {
    if (occurrence) {
      const merchant =
        occurrence.merchant === null ? undefined : ledger.merchantsById.get(occurrence.merchant);
      return {
        ...valuesOf(transactionOf(occurrence, occurrence.date), ledger, locale),
        repeat: original ? repeatOf(original) : "once",
        payeeText: merchant?.title ?? occurrence.payee ?? "",
      };
    }
    if (!original && copy) {
      const values = valuesOf(copy, ledger, locale);
      if (values.kind === "expense") {
        return {
          ...values,
          amount: values.charged || values.amount,
          currency: "",
          charged: "",
          qrCode: "",
          repeat: yearly ? "year" : "month",
          payeeText: payeeOf(copy, ledger.merchantsById) ?? "",
        };
      }
    }
    if (!original) {
      return {
        ...newValues(ledger, undefined, undefined, defaults),
        repeat: "month",
        payeeText: "",
      };
    }
    const plan = planTransaction(original, markers);
    const merchant = plan.merchant === null ? undefined : ledger.merchantsById.get(plan.merchant);
    return {
      ...valuesOf(plan, ledger, locale),
      repeat: repeatOf(original),
      payeeText: merchant?.title ?? plan.payee ?? "",
    };
  });

  // the payee as typed; a known merchant's name keeps the merchant
  const withPayee = (values: PlanValues): EditorValues => {
    const text = values.payeeText.trim();
    const baseMerchant = occurrence ? occurrence.merchant : original?.merchant;
    const merchant =
      baseMerchant && ledger.merchantsById.get(baseMerchant)?.title === text ? baseMerchant : null;
    return {
      ...values,
      payee: merchant ? payeeValue.merchant(merchant) : text ? payeeValue.text(text) : "",
    };
  };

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
      if (!result.ok) {
        return;
      }
      const legs = transactionFrom(result.draft, undefined, ledger.user.id);
      if (occurrence) {
        const nextMarker: ReminderMarker = {
          ...occurrence,
          changed: 0,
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
          date: value.date,
        };
        save.mutate(saveMarkerChanges(occurrence, original, nextMarker, markers), {
          onError: () => fail(m.editor_save_failed()),
        });
        onClose();
        return;
      }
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
          : original?.endDate && original.endDate >= value.date && same
            ? original.endDate
            : null,
      };
      save.mutate(saveReminderChanges(reminder, markers, today, original), {
        onError: () => fail(m.editor_save_failed()),
      });
      onClose();
    },
  });

  const values = useStore(form.store, (state) => state.values);
  const kind = values.kind;
  const accounts = ledger.accounts.filter((a) => kind === "transfer" || a.type !== "debt");
  useHotkey(shortcuts.save, () => void form.handleSubmit());
  useHotkey(shortcuts.close, onClose);
  // switching between expense and income keeps only the categories that side lists: a plan is
  // never a refund, an income in an expense category
  const changeKind = (next: EditorKind) => {
    form.setFieldValue("kind", next);
    if (next === "expense" || next === "income") {
      form.setFieldValue(
        "categories",
        values.categories.filter((id) => {
          const tag = ledger.tagsById.get(id);
          return tag !== undefined && (next === "income" ? tag.showIncome : tag.showOutcome);
        }),
      );
    }
  };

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
            {editingOccurrence
              ? m.plan_edit_occurrence()
              : series
                ? m.plan_edit_series()
                : original
                  ? m.plan_edit_title()
                  : m.plan_new_title()}
          </h2>
          {(editingOccurrence || original) && (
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
                <IoEllipsisVertical />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto">
                {editingOccurrence ? (
                  <>
                    {series && original && (
                      <>
                        <DropdownMenuItem
                          render={
                            <Link
                              from="/schedule/"
                              to="/schedule"
                              search={(prev) => ({
                                ...prev,
                                plan: original.id,
                                occurrence: undefined,
                                record: undefined,
                              })}
                            />
                          }
                        >
                          <IoRepeat />
                          {m.plan_edit_series()}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                      </>
                    )}
                    <DropdownMenuItem
                      variant="destructive"
                      disabled={skipping}
                      onClick={() => {
                        skip(occurrence);
                        onClose();
                      }}
                    >
                      <IoPlaySkipForward />
                      {m.plan_skip()}
                    </DropdownMenuItem>
                  </>
                ) : (
                  <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
                    <IoTrash />
                    {series ? m.plan_delete_series() : m.editor_delete()}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="close"
                  size="icon-sm"
                  aria-label={m.close()}
                  onClick={onClose}
                />
              }
            >
              <IoClose />
            </TooltipTrigger>
            <TooltipContent>{m.close()}</TooltipContent>
          </Tooltip>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-3 max-sm:px-4">
          <FieldGroup className="gap-4">
            {editingOccurrence
              ? series &&
                original && (
                  <Button
                    type="button"
                    variant="quiet"
                    size="xs"
                    nativeButton={false}
                    className="-mx-2 self-start"
                    render={
                      <Link
                        from="/schedule/"
                        to="/schedule"
                        search={(prev) => ({
                          ...prev,
                          plan: original.id,
                          occurrence: undefined,
                          record: undefined,
                        })}
                      />
                    }
                  >
                    <IoRepeat data-icon="inline-start" />
                    {m.plan_edit_series()}
                  </Button>
                )
              : series && (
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
                      options={optionsOf(accounts, ledger, field.state.value, values.to)}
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
                      options={optionsOf(accounts, ledger, field.state.value, values.from)}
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
                      options={optionsOf(accounts, ledger, field.state.value)}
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

            {editingOccurrence ? (
              <form.Field name="date">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="plan-date">{m.editor_date()}</FieldLabel>
                    <DatePicker
                      id="plan-date"
                      value={dateOf(field.state.value)}
                      onValueChange={(date) => field.handleChange(isoDate(date))}
                    />
                  </Field>
                )}
              </form.Field>
            ) : (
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
            )}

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

        <div className="flex items-center gap-2 px-6 pt-3 pb-5 max-sm:px-4 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
          {editingOccurrence && (
            <Button
              type="button"
              variant="destructive"
              disabled={skipping}
              onClick={() => {
                skip(occurrence);
                onClose();
              }}
            >
              <IoPlaySkipForward data-icon="inline-start" />
              {m.plan_skip()}
            </Button>
          )}
          <Button type="submit" className="flex-1" disabled={save.isPending}>
            {m.editor_save()}
            <ShortcutKeys keys={caps(shortcuts.save)} />
          </Button>
        </div>
      </form>
      {original && !editingOccurrence && (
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
