import { useForm, useStore } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { useId } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { CurrencyCombobox } from "#/components/currency-combobox.tsx";
import { DatePicker } from "#/components/date-picker.tsx";
import { AmountInput } from "#/components/money/amount-input.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "#/components/ui/input-group.tsx";
import { Input } from "#/components/ui/input.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useOverlay } from "#/lib/navigation.ts";
import {
  bankChoices,
  defaultTitle,
  NEW_ACCOUNT_TYPES,
  newAccountFields,
  newAccountRows,
  newAccountTypeLabel,
  newAccountValues,
  payoutLabel,
  PAYOUTS,
  withType,
} from "@aqmoney/core/accounts-panel/new-account.ts";
import type { NewAccountProblems } from "@aqmoney/core/accounts-panel/new-account.ts";
import { parseBalance } from "@aqmoney/core/accounts-panel/set-balance.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { transactionAccount } from "@aqmoney/core/lib/device-preferences.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { amountInputText } from "@aqmoney/core/lib/money.ts";
import { dateOf, isoDate } from "@aqmoney/core/lib/month.ts";
import { useCreateAccount } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { useCompanies } from "@aqmoney/core/shared/api/zenmoney/companies.ts";
import type { Company } from "@aqmoney/core/shared/api/zenmoney/companies.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** Opens the "New account" dialog, which the shell holds. */
export const useNewAccount = () => {
  const [, setOpen] = useOverlay("new-account");
  return () => setOpen(true);
};

/** An account added by hand: what it is, what it holds, and what it is called. */
export function AccountNewDialog() {
  const [open, setOpen] = useOverlay("new-account");
  const { ledger } = useLedger();
  return (
    <Dialog open={open && Boolean(ledger)} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{m.account_new()}</DialogTitle>
        </DialogHeader>
        {open && ledger && <AccountNewForm ledger={ledger} onClose={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AccountNewForm({ ledger, onClose }: { ledger: Ledger; onClose: () => void }) {
  const id = useId();
  const locale = useSelector(localeAtom);
  const today = useToday();
  const create = useCreateAccount();
  const companies = useCompanies().data;
  const rowsOf = (values: ReturnType<typeof newAccountValues>, accountId: string) =>
    newAccountRows(values, {
      user: ledger.user.id,
      title: defaultTitle(values, companies),
      id: accountId,
    });
  const form = useForm({
    defaultValues: { ...newAccountValues(ledger.currency, today), usual: false },
    validators: {
      onSubmit: ({ value }) => {
        const { problems } = rowsOf(value, "");
        return problems && { fields: problems };
      },
    },
    onSubmit: ({ value }) => {
      const rows = rowsOf(value, crypto.randomUUID());
      if (rows.problems) {
        return;
      }
      // saved here at once; the server is told in the background, and a refusal undoes it here too
      create.mutate(rows, {
        onError: () =>
          toast.add({
            title: m.editor_save_failed(),
            description: m.editor_undone(),
            type: "error",
          }),
      });
      if (value.usual && !newAccountFields(value.type).terms) {
        transactionAccount.set(rows.account.id);
      }
      onClose();
    },
  });

  const values = useStore(form.store, (state) => state.values);
  const { type } = values;
  const fields = newAccountFields(type);
  const loan = type === "loan";
  // the main currency goes without saying
  const code =
    values.instrument === ledger.currency
      ? undefined
      : ledger.currencyOf(values.instrument).shortTitle;
  // what a deposit or a loan began with is what it holds now, until said otherwise
  const holds = Math.abs(parseBalance(values.balance) ?? 0);

  /** A number or an amount with its unit, and what is wrong with it. */
  const numberField = (
    name: Extract<keyof NewAccountProblems, "creditLimit" | "opening" | "term" | "rate">,
    label: string,
    unit: string | undefined,
    placeholder?: string,
  ) => (
    <form.Field name={name}>
      {(field) => {
        const error = field.state.meta.errors[0];
        return (
          <Field data-invalid={Boolean(error)}>
            <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id={`${id}-${name}`}
                inputMode={name === "term" ? "numeric" : "decimal"}
                autoComplete="off"
                placeholder={placeholder}
                value={field.state.value}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? `${id}-${name}-error` : undefined}
                onChange={(event) => field.handleChange(event.target.value)}
              />
              {unit && (
                <InputGroupAddon align="inline-end">
                  <InputGroupText>{unit}</InputGroupText>
                </InputGroupAddon>
              )}
            </InputGroup>
            {error && <FieldError id={`${id}-${name}-error`}>{error}</FieldError>}
          </Field>
        );
      }}
    </form.Field>
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldGroup className="gap-4">
        <form.Field name="balance">
          {(field) => {
            const error = field.state.meta.errors[0];
            return (
              <div className="flex flex-col items-center gap-1">
                <AmountInput
                  id={id + "-balance"}
                  currency={code}
                  placeholder="0"
                  value={field.state.value}
                  aria-invalid={Boolean(error) || undefined}
                  aria-describedby={error ? id + "-balance-error" : undefined}
                  onChange={(event) => field.handleChange(event.target.value)}
                  autoFocus
                />
                <label
                  htmlFor={id + "-balance"}
                  className="type-label font-normal text-muted-foreground"
                >
                  {loan ? m.account_owed_now() : m.account_balance_now()}
                </label>
                {error && <FieldError id={id + "-balance-error"}>{error}</FieldError>}
              </div>
            );
          }}
        </form.Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={id + "-type"}>{m.account_type()}</FieldLabel>
            <Select
              value={type}
              onValueChange={(next: (typeof NEW_ACCOUNT_TYPES)[number] | null) => {
                if (next) {
                  form.setFieldValue("inBalance", withType(values, next).inBalance);
                  form.setFieldValue("type", next);
                }
              }}
              items={NEW_ACCOUNT_TYPES.map((value) => ({
                value,
                label: newAccountTypeLabel[value](),
              }))}
            >
              <SelectTrigger id={id + "-type"} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {NEW_ACCOUNT_TYPES.map((value) => (
                    <SelectItem key={value} value={value}>
                      <AccountGlyph type={value} />
                      {newAccountTypeLabel[value]()}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <form.Field name="instrument">
            {(field) => (
              <Field>
                <FieldLabel htmlFor={id + "-currency"}>{m.editor_currency()}</FieldLabel>
                <CurrencyCombobox
                  id={id + "-currency"}
                  instruments={ledger.instruments}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                />
              </Field>
            )}
          </form.Field>
        </div>
        {fields.bank && (
          <form.Field name="company">
            {(field) => (
              <Field>
                <FieldLabel htmlFor={id + "-bank"}>{m.account_bank()}</FieldLabel>
                <BankCombobox
                  id={id + "-bank"}
                  companies={companies}
                  ledger={ledger}
                  type={type}
                  value={field.state.value}
                  onValueChange={field.handleChange}
                />
              </Field>
            )}
          </form.Field>
        )}
        <form.Field name="title">
          {(field) => (
            <Field>
              <FieldLabel htmlFor={id + "-name"}>{m.account_name()}</FieldLabel>
              <Input
                id={id + "-name"}
                autoComplete="off"
                placeholder={defaultTitle(values, companies)}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
              />
            </Field>
          )}
        </form.Field>
        {fields.digits && (
          <form.Field name="digits">
            {(field) => {
              const error = field.state.meta.errors[0];
              return (
                <Field data-invalid={Boolean(error)}>
                  <FieldLabel htmlFor={id + "-digits"}>{m.account_digits()}</FieldLabel>
                  <Input
                    id={id + "-digits"}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="0000"
                    value={field.state.value}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? id + "-digits-error" : undefined}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                  {error && <FieldError id={id + "-digits-error"}>{error}</FieldError>}
                </Field>
              );
            }}
          </form.Field>
        )}
        {fields.creditLimit && numberField("creditLimit", m.account_credit_limit(), code, "0")}
        {fields.terms && (
          <div className="grid gap-4 sm:grid-cols-2">
            {numberField(
              "opening",
              loan ? m.account_opening_loan() : m.account_opening_deposit(),
              code,
              holds ? amountInputText(holds, locale) : "0",
            )}
            {numberField("rate", m.account_rate(), "%", "0")}
            {numberField("term", m.account_term(), m.account_term_months())}
            {loan ? (
              <form.Field name="equal">
                {(field) => (
                  <ChoiceField
                    id={id + "-repayment"}
                    label={m.account_repayment()}
                    value={field.state.value ? "equal" : "falling"}
                    options={[
                      { value: "equal", label: m.account_repayment_equal() },
                      { value: "falling", label: m.account_repayment_falling() },
                    ]}
                    onValueChange={(next) => field.handleChange(next === "equal")}
                  />
                )}
              </form.Field>
            ) : (
              <form.Field name="payout">
                {(field) => (
                  <ChoiceField
                    id={id + "-payout"}
                    label={m.account_payout()}
                    value={field.state.value}
                    options={PAYOUTS.map((value) => ({ value, label: payoutLabel[value]() }))}
                    onValueChange={field.handleChange}
                  />
                )}
              </form.Field>
            )}
            <form.Field name="startDate">
              {(field) => (
                <Field className="sm:col-span-2">
                  <FieldLabel htmlFor={id + "-start"}>
                    {loan ? m.account_opened_loan() : m.account_opened_deposit()}
                  </FieldLabel>
                  <DatePicker
                    id={id + "-start"}
                    value={dateOf(field.state.value)}
                    onValueChange={(date) => field.handleChange(isoDate(date))}
                  />
                </Field>
              )}
            </form.Field>
          </div>
        )}
        <div className="flex flex-col gap-3">
          {(
            [
              ...(type === "deposit"
                ? [{ name: "capitalization" as const, label: m.account_capitalization() }]
                : []),
              ...(fields.terms ? [] : [{ name: "usual" as const, label: m.account_use_for_new() }]),
              { name: "inBalance", label: m.account_include_in_balance() },
              ...(fields.savings
                ? [{ name: "savings" as const, label: m.account_mark_savings() }]
                : []),
            ] as const
          ).map(({ name, label }) => (
            <form.Field key={name} name={name}>
              {(field) => (
                <Field orientation="horizontal">
                  <Checkbox
                    id={`${id}-${name}`}
                    checked={field.state.value}
                    onCheckedChange={field.handleChange}
                  />
                  <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
                </Field>
              )}
            </form.Field>
          ))}
        </div>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="secondary" />}>
            {m.cancel()}
          </DialogClose>
          <Button type="submit">{m.editor_save()}</Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  );
}

function ChoiceField<Value extends string>({
  id,
  label,
  value,
  options,
  onValueChange,
}: {
  id: string;
  label: string;
  value: Value;
  options: ReadonlyArray<{ value: Value; label: string }>;
  onValueChange: (value: Value) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        value={value}
        onValueChange={(next: Value | null) => next !== null && onValueChange(next)}
        items={options}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

/** ZenMoney knows thousands of banks; the list draws the nearest of them, and the rest are found by name. */
const BANKS_SHOWN = 60;

function BankCombobox({
  id,
  companies,
  ledger,
  type,
  value,
  onValueChange,
}: {
  id: string;
  companies: ReadonlyMap<number, Company> | undefined;
  ledger: Ledger;
  type: string;
  value: number | null;
  onValueChange: (company: number | null) => void;
}) {
  const locale = useSelector(localeAtom);
  const banks = companies ? bankChoices(companies, ledger, locale) : [];
  return (
    <Combobox
      items={banks.map((bank) => bank.id)}
      limit={BANKS_SHOWN}
      itemToStringLabel={(bank: number) => companies?.get(bank)?.title ?? ""}
      value={value}
      onValueChange={onValueChange}
    >
      <ComboboxInput
        id={id}
        placeholder={m.account_bank_none()}
        showClear={value !== null}
        className="w-full"
      >
        {value !== null && (
          <InputGroupAddon>
            <AccountGlyph type={type} company={value} />
          </InputGroupAddon>
        )}
      </ComboboxInput>
      <ComboboxContent>
        <ComboboxEmpty>{m.account_bank_empty()}</ComboboxEmpty>
        <ComboboxList>
          {(bank: number) => (
            <ComboboxItem key={bank} value={bank}>
              <AccountGlyph type="checking" company={bank} />
              {companies?.get(bank)?.title}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
