import { PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { useForm } from "@tanstack/react-form";
import { useId, useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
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
  DialogTrigger,
} from "#/components/ui/dialog.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { InputGroupAddon } from "#/components/ui/input-group.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { banksWithLogos } from "#/lib/bank-logo.ts";
import { accountIcons, accountSymbolNames, type AccountIcon } from "#/lib/device-preferences.ts";
import {
  accountGroup,
  accountInUse,
  otherHolder,
  useDeleteAccount,
  useSaveAccount,
  type Account,
} from "#/shared/api/zenmoney/accounts.ts";
import {
  joinCandidates,
  joinedRows,
  joinedTitle,
  sidesOf,
} from "#/shared/api/zenmoney/joined-accounts.ts";
import { referrersOf } from "#/shared/api/zenmoney/references.ts";
import { useReplica } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { parseSyncIds } from "../lib/sync-ids.ts";

export function AccountEditDialog({
  account,
  ledger,
  compact = false,
  className,
}: {
  /** A joined account's main one. */
  account: Account;
  ledger: Ledger;
  /** The smaller button of a sidebar row. */
  compact?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="quiet" size={compact ? "icon-xs" : "icon-sm"} className={className} />
        }
        aria-label={m.account_edit_named({ account: account.title })}
        title={m.account_edit()}
      >
        <PencilSimpleIcon />
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{m.account_edit()}</DialogTitle>
        </DialogHeader>
        {open && (
          <AccountEditForm account={account} ledger={ledger} onClose={() => setOpen(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AccountEditForm({
  account,
  ledger,
  onClose,
}: {
  account: Account;
  ledger: Ledger;
  onClose: () => void;
}) {
  const id = useId();
  const saveAccount = useSaveAccount();
  const replica = useReplica();
  const sides = sidesOf(account, ledger.joined);
  const candidates = joinCandidates(account, ledger.accountsById.values(), ledger.joined).filter(
    (a) => otherHolder(a, ledger.users, ledger.user.id) === undefined,
  );
  const codeOf = (a: Account) => ledger.currencyOf(a.instrument).shortTitle;
  // Read once as the editor opens: an account in use is archived, not deleted (see `accountInUse`), and one joined
  // with others is taken apart first.
  const [deletable] = useState(
    () =>
      account.type !== "debt" &&
      sides.length === 1 &&
      !accountInUse(referrersOf(replica().collections), account.id),
  );
  const deposit = account.type === "deposit";
  const reserved = accountGroup(account) === "reserves";
  // cash has no number
  const numbered = account.type !== "cash";
  const digits = (account.syncID ?? []).join(", ");
  const form = useForm({
    defaultValues: {
      title: account.title,
      icon: (accountIcons.atom.get()[account.id] ?? "auto") satisfies AccountIcon,
      inBalance: account.inBalance,
      savings: account.savings === true,
      reserved,
      archive: account.archive,
      digits,
      currencies: sides.filter((a) => a.id !== account.id).map((a) => a.id),
    },
    onSubmit: async ({ value }) => {
      const title = value.title.trim();
      const inBalance = !value.reserved && value.inBalance;
      let savings = account.savings;
      if (deposit) {
        // Preserve an unset flag on unrelated edits. Moving an in-balance deposit with
        // savings=false out of Balance alone must not silently turn it into a reserve.
        if (value.reserved) savings = false;
        else if (reserved || (!inBalance && savings === false)) savings = true;
      } else if (value.savings !== (account.savings === true)) {
        savings = value.savings;
      }

      // left as it was unless edited: another app may keep a longer one
      const ids = value.digits === digits ? undefined : parseSyncIds(value.digits);
      const syncID = ids === undefined ? account.syncID : ids.length > 0 ? ids : null;

      const rows = joinedRows(
        { ...account, title, savings, syncID, inBalance, archive: value.archive },
        sides,
        candidates.filter((a) => value.currencies.includes(a.id)),
        codeOf,
      ).filter((row) => {
        const saved = ledger.accountsById.get(row.id);
        return (
          row.syncID !== saved?.syncID ||
          row.title !== saved.title ||
          row.inBalance !== saved.inBalance ||
          row.savings !== saved.savings ||
          row.archive !== saved.archive ||
          row.role !== saved.role
        );
      });
      if (rows.length > 0) {
        try {
          await saveAccount.mutateAsync(rows);
        } catch {
          toast.add({
            title: m.editor_save_failed(),
            description: m.editor_undone(),
            type: "error",
          });
          return;
        }
      }

      const current = accountIcons.atom.get();
      if (value.icon !== (current[account.id] ?? "auto")) {
        const updated = { ...current };
        if (value.icon === "auto") delete updated[account.id];
        else updated[account.id] = value.icon;
        accountIcons.set(updated);
      }
      onClose();
    },
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldGroup className="gap-4">
        <form.Field
          name="title"
          validators={{
            onSubmit: ({ value }) => (value.trim() ? undefined : m.name_required()),
          }}
        >
          {(field) => {
            const error = field.state.meta.errors[0];
            return (
              <Field data-invalid={Boolean(error)}>
                <FieldLabel htmlFor={id + "-name"}>{m.account_name()}</FieldLabel>
                <Input
                  id={id + "-name"}
                  value={field.state.value}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? id + "-error" : undefined}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                />
                {error && <FieldError id={id + "-error"}>{error}</FieldError>}
              </Field>
            );
          }}
        </form.Field>
        <form.Field name="icon">
          {(field) => (
            <AccountIconField
              id={id + "-icon"}
              account={account}
              value={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        {numbered && (
          <form.Field
            name="digits"
            validators={{
              onSubmit: ({ value }) =>
                value === digits || parseSyncIds(value) ? undefined : m.account_digits_invalid(),
            }}
          >
            {(field) => {
              const error = field.state.meta.errors[0];
              return (
                <Field data-invalid={Boolean(error)}>
                  <FieldLabel htmlFor={id + "-digits"}>{m.account_digits()}</FieldLabel>
                  <Input
                    id={id + "-digits"}
                    inputMode="numeric"
                    autoComplete="off"
                    value={field.state.value}
                    aria-invalid={Boolean(error)}
                    aria-describedby={id + "-digits-help"}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                  <FieldDescription id={id + "-digits-help"}>
                    {m.account_digits_description()}
                  </FieldDescription>
                  {error && <FieldError>{error}</FieldError>}
                </Field>
              );
            }}
          </form.Field>
        )}
        {candidates.length > 0 && (
          <form.Field name="currencies">
            {(field) => {
              const picked = candidates.filter((a) => field.state.value.includes(a.id));
              return (
                <FieldSet className="gap-3">
                  <FieldLegend variant="label" className="mb-0">
                    {m.account_currencies()}
                  </FieldLegend>
                  <FieldDescription>
                    <form.Subscribe selector={(state) => state.values.title.trim()}>
                      {(title) =>
                        m.account_currencies_description({
                          example: joinedTitle(title, codeOf(picked[0] ?? candidates[0]!)),
                        })
                      }
                    </form.Subscribe>
                  </FieldDescription>
                  {candidates.map((a) => {
                    const checked = field.state.value.includes(a.id);
                    return (
                      <Field key={a.id} orientation="horizontal">
                        <Checkbox
                          id={id + "-" + a.id}
                          checked={checked}
                          // an account holds each currency once
                          disabled={!checked && picked.some((p) => p.instrument === a.instrument)}
                          onCheckedChange={(on) =>
                            field.handleChange(
                              on
                                ? [...field.state.value, a.id]
                                : field.state.value.filter((other) => other !== a.id),
                            )
                          }
                        />
                        <FieldLabel htmlFor={id + "-" + a.id} className="min-w-0">
                          <span className="w-12 shrink-0 text-muted-foreground">{codeOf(a)}</span>
                          <span className="truncate">{a.title}</span>
                        </FieldLabel>
                      </Field>
                    );
                  })}
                </FieldSet>
              );
            }}
          </form.Field>
        )}
        <div className="flex flex-col gap-3">
          <form.Subscribe selector={(state) => state.values.reserved}>
            {(setAside) =>
              (
                [
                  { name: "inBalance", label: m.account_include_in_balance() },
                  ...(deposit ? [{ name: "reserved" as const, label: m.account_reserve() }] : []),
                  ...(!deposit && account.type !== "loan"
                    ? [{ name: "savings" as const, label: m.account_mark_savings() }]
                    : []),
                  { name: "archive", label: m.accounts_archived() },
                ] as const
              ).map(({ name, label }) => {
                const disabled = name === "inBalance" && setAside;
                return (
                  <form.Field key={name} name={name}>
                    {(field) => (
                      <Field orientation="horizontal">
                        <Checkbox
                          id={id + "-" + name}
                          checked={!disabled && field.state.value}
                          disabled={disabled}
                          onCheckedChange={field.handleChange}
                        />
                        <FieldContent>
                          <FieldLabel htmlFor={id + "-" + name}>{label}</FieldLabel>
                          {name === "reserved" && (
                            <FieldDescription>{m.account_reserve_description()}</FieldDescription>
                          )}
                        </FieldContent>
                      </Field>
                    )}
                  </form.Field>
                );
              })
            }
          </form.Subscribe>
        </div>
        <DialogFooter>
          {deletable && <DeleteAccount account={account} onDone={onClose} />}
          <DialogClose render={<Button type="button" variant="secondary" />}>
            {m.cancel()}
          </DialogClose>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button type="submit" disabled={isSubmitting}>
                {m.editor_save()}
              </Button>
            )}
          </form.Subscribe>
        </DialogFooter>
      </FieldGroup>
    </form>
  );
}

function DeleteAccount({ account, onDone }: { account: Account; onDone: () => void }) {
  const remove = useDeleteAccount();
  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={<Button type="button" variant="destructive" className="sm:mr-auto" />}
      >
        <TrashIcon data-icon="inline-start" />
        {m.editor_delete()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.confirm_delete_title({ name: account.title })}</AlertDialogTitle>
          <AlertDialogDescription>{m.account_delete_description()}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              onDone();
              remove.mutate(account, {
                onSuccess: () => {
                  const icons = accountIcons.atom.get();
                  if (account.id in icons) {
                    const { [account.id]: _, ...rest } = icons;
                    accountIcons.set(rest);
                  }
                },
                onError: () =>
                  toast.add({
                    title: m.editor_delete_failed(),
                    description: m.editor_undone(),
                    type: "error",
                  }),
              });
            }}
          >
            {m.editor_delete()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const symbolLabels = {
  cash: m.account_icon_cash,
  ccard: m.account_icon_card,
  checking: m.account_icon_bank,
  deposit: m.account_icon_piggy_bank,
  loan: m.account_icon_loan,
  emoney: m.account_icon_wallet,
  star: m.account_icon_star,
  house: m.account_icon_house,
};

const bankLabels = new Map(
  banksWithLogos.map(({ id, name, country }) => [id, `${name} · ${country}`]),
);
const iconChoices: AccountIcon[] = ["auto", ...accountSymbolNames, ...bankLabels.keys()];

function iconLabel(icon: AccountIcon) {
  if (typeof icon === "number") return bankLabels.get(icon) ?? m.account_icon_auto();
  return icon === "auto" ? m.account_icon_auto() : symbolLabels[icon]();
}

function AccountIconField({
  id,
  account,
  value,
  onChange,
}: {
  id: string;
  account: Account;
  value: AccountIcon;
  onChange: (value: AccountIcon) => void;
}) {
  const savings = accountGroup(account) === "savings";
  return (
    <Field>
      <FieldLabel htmlFor={id}>{m.category_icon()}</FieldLabel>
      <Combobox
        items={iconChoices}
        itemToStringLabel={iconLabel}
        value={value}
        onValueChange={(next) => onChange(next ?? "auto")}
      >
        <ComboboxInput id={id} placeholder={m.account_icon_search()} className="w-full">
          <InputGroupAddon>
            <AccountGlyph account={account} icon={value} savings={savings} />
          </InputGroupAddon>
        </ComboboxInput>
        <ComboboxContent>
          <ComboboxEmpty>{m.account_icon_empty()}</ComboboxEmpty>
          <ComboboxList>
            {(icon: AccountIcon) => (
              <ComboboxItem key={icon} value={icon}>
                <AccountGlyph account={account} icon={icon} savings={savings} />
                {iconLabel(icon)}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}
