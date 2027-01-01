import { IoCheckmark, IoClose } from "react-icons/io5";
import { Fragment, useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { ChevronExpandIcon } from "#/components/icons.tsx";
import { Row, RowContent, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet.tsx";
import { usePhone } from "#/hooks/use-phone.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { groupOf } from "@aqmoney/core/transaction-editor/options.ts";
import type { AccountOption } from "@aqmoney/core/transaction-editor/options.ts";
import { AccountCurrencies } from "./account-currencies.tsx";

// An account row of the editor: the account's logo or glyph and its name, as the accounts panel
// marks it, with what the edit leaves on it at the end. Its label is for screen readers; the row
// says what it holds. Every option, the transaction's own archived account too, is in the list,
// so the closed field always names what is chosen.
export function EditorAccount({
  id,
  label,
  options,
  value,
  onValueChange,
  error,
  children,
}: {
  id: string;
  label: string;
  options: ReadonlyArray<AccountOption>;
  value: string;
  onValueChange: (value: string) => void;
  error: string | undefined;
  /** At the row's end, before the caret: the balance after the edit. A phone's row has no room for it. */
  children?: React.ReactNode;
}) {
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id} className="sr-only">
        {label}
      </FieldLabel>
      {phone ? (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={<Button id={id} variant="row" size="row" />}
            aria-invalid={error ? true : undefined}
            aria-label={selected ? `${label}: ${selected.label}` : label}
          >
            {label}
            <span className="ml-auto flex min-w-0 items-center gap-2 text-muted-foreground">
              {selected && <AccountMark option={selected} className="[&_img]:size-6" />}
              <span className="truncate">{selected?.label ?? m.editor_account_placeholder()}</span>
            </span>
            <ChevronExpandIcon className="size-4! text-faint" />
          </SheetTrigger>
          <SheetContent side="bottom" showCloseButton={false} className="max-h-[80dvh] gap-0">
            <div className="flex items-center justify-between px-4 py-3">
              <SheetTitle>{label}</SheetTitle>
              <SheetClose render={<Button variant="close" size="icon-sm" aria-label={m.close()} />}>
                <IoClose />
              </SheetClose>
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {options.map((option, i) => (
                <Fragment key={option.value}>
                  {heading(options, i) && (
                    <p className="px-3 pt-3 pb-1 type-label text-muted-foreground">
                      {heading(options, i)}
                    </p>
                  )}
                  <Row
                    density="compact"
                    selected={option.value === value}
                    render={<button type="button" aria-pressed={option.value === value} />}
                    onClick={() => {
                      onValueChange(option.value);
                      setOpen(false);
                    }}
                  >
                    <AccountMark option={option} />
                    <RowContent>
                      <RowTitle>{option.label}</RowTitle>
                    </RowContent>
                    <RowTrailing>
                      {option.account?.archive && m.accounts_archived()}
                      {option.value === value && <IoCheckmark aria-hidden />}
                    </RowTrailing>
                  </Row>
                </Fragment>
              ))}
            </div>
          </SheetContent>
        </Sheet>
      ) : (
        <Select
          items={options.map((o) => ({ value: o.value, label: o.label }))}
          value={value || null}
          onValueChange={(next: string | null) => onValueChange(next ?? "")}
        >
          <SelectTrigger
            id={id}
            variant="filled"
            aria-invalid={error ? true : undefined}
            className="w-full"
          >
            {/* The mark's 32px slot sits in the row's padding, and the value clips what spills
              out of it, so the value itself moves left with the mark rather than cutting it. */}
            <SelectValue className={value ? "-ml-1.5" : undefined}>
              {(selected: string | null) => {
                const option = options.find((o) => o.value === selected);
                if (!option) {
                  return m.editor_account_placeholder();
                }
                return (
                  <>
                    <AccountMark option={option} />
                    <span className="truncate">{option.label}</span>
                  </>
                );
              }}
            </SelectValue>
            {children}
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {options.map((option, i) => (
                <Fragment key={option.value}>
                  {heading(options, i) && <SelectLabel>{heading(options, i)}</SelectLabel>}
                  <SelectItem value={option.value}>
                    <AccountMark option={option} />
                    <span className="truncate">{option.label}</span>
                    {option.account?.archive && (
                      <span className="ml-auto type-label text-muted-foreground">
                        {m.accounts_archived()}
                      </span>
                    )}
                  </SelectItem>
                </Fragment>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      )}
      <AccountCurrencies
        option={selected}
        onValueChange={onValueChange}
        className="max-sm:px-4 max-sm:pb-3"
      />
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}

const GROUP_LABELS = {
  accounts: m.accounts_group_accounts,
  savings: m.accounts_group_savings,
  loans: m.accounts_group_loans,
  reserves: m.accounts_group_reserves,
  debts: m.accounts_group_debts,
};

const key = (o: AccountOption) => (o.frequent ? "frequent" : groupOf(o));

/** The group's name where one starts, and only when the list holds more than one group. */
function heading(options: ReadonlyArray<AccountOption>, i: number) {
  const group = key(options[i]);
  if (i > 0 && key(options[i - 1]) === group) {
    return null;
  }
  if (options.every((o) => key(o) === group)) {
    return null;
  }
  return group === "frequent" ? m.editor_accounts_frequent() : GROUP_LABELS[group]();
}

function AccountMark({ option, className }: { option: AccountOption; className?: string }) {
  const { account } = option;
  return (
    <AccountGlyph
      account={account}
      savings={account ? accountGroup(account) === "savings" : false}
      className={className}
    />
  );
}
