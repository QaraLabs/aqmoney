import { CaretDownIcon, CheckIcon, XIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Row, RowContent, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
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
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { m } from "#/shared/i18n/messages.js";

import type { AccountOption } from "../lib/options.ts";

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
  options: readonly AccountOption[];
  value: string;
  onValueChange: (value: string) => void;
  error: string | undefined;
  /** At the row's end, before the caret: the balance after the edit. */
  children?: React.ReactNode;
}) {
  const phone = useMediaQuery("(max-width: 639px)");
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
            render={<Button id={id} variant="secondary" className="w-full justify-between" />}
            aria-invalid={error ? true : undefined}
            aria-label={selected ? `${label}: ${selected.label}` : label}
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {selected && <AccountMark option={selected} />}
              <span className="truncate">{selected?.label ?? m.editor_account_placeholder()}</span>
            </span>
            {children}
            <CaretDownIcon className="size-4 text-muted-foreground" />
          </SheetTrigger>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            className="max-h-[80dvh] gap-0 rounded-t-4xl"
          >
            <div className="flex items-center justify-between px-4 py-3">
              <SheetTitle>{label}</SheetTitle>
              <SheetClose render={<Button variant="quiet" size="icon-sm" aria-label={m.close()} />}>
                <XIcon />
              </SheetClose>
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {options.map((option) => (
                <Row
                  key={option.value}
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
                    {option.value === value && <CheckIcon aria-hidden />}
                  </RowTrailing>
                </Row>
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
                if (!option) return m.editor_account_placeholder();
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
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  <AccountMark option={option} />
                  <span className="truncate">{option.label}</span>
                  {option.account?.archive && (
                    <span className="ml-auto type-label text-muted-foreground">
                      {m.accounts_archived()}
                    </span>
                  )}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      )}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}

function AccountMark({ option, className }: { option: AccountOption; className?: string }) {
  const { account } = option;
  return (
    <AccountGlyph
      // an account that is gone shows the plain wallet glyph
      type={account?.type ?? ""}
      company={account?.company ?? null}
      savings={account ? accountGroup(account) === "savings" : false}
      className={className}
    />
  );
}
