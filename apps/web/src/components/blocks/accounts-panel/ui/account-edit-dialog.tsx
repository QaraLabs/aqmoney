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
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { InputGroupAddon } from "#/components/ui/input-group.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { banksWithLogos } from "#/lib/bank-logo.ts";
import { accountIcons, accountSymbolNames, type AccountIcon } from "#/lib/device-preferences.ts";
import {
  accountGroup,
  accountInUse,
  useDeleteAccount,
  useSaveAccount,
  type Account,
} from "#/shared/api/zenmoney/accounts.ts";
import { referrersOf } from "#/shared/api/zenmoney/references.ts";
import { useReplica } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { parseSyncIds } from "../lib/sync-ids.ts";

export function AccountEditDialog({
  account,
  compact = false,
  className,
}: {
  account: Account;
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.account_edit()}</DialogTitle>
        </DialogHeader>
        {open && <AccountEditForm account={account} onClose={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AccountEditForm({ account, onClose }: { account: Account; onClose: () => void }) {
  const id = useId();
  const saveAccount = useSaveAccount();
  const replica = useReplica();
  // Read once as the editor opens: an account in use is archived, not deleted (see `accountInUse`).
  const [deletable] = useState(
    () => account.type !== "debt" && !accountInUse(referrersOf(replica().collections), account.id),
  );
  const savingsFlagEditable = account.type !== "deposit" && account.type !== "loan";
  // cash has no number
  const numbered = account.type !== "cash";
  const digits = (account.syncID ?? []).join(", ");
  const form = useForm({
    defaultValues: {
      title: account.title,
      icon: (accountIcons.atom.get()[account.id] ?? "auto") satisfies AccountIcon,
      inBalance: account.inBalance,
      savings: account.savings === true,
      archive: account.archive,
      digits,
    },
    onSubmit: async ({ value }) => {
      const title = value.title.trim();
      const savings =
        savingsFlagEditable && value.savings !== (account.savings === true)
          ? value.savings
          : account.savings;

      // left as it was unless edited: another app may keep a longer one
      const ids = value.digits === digits ? undefined : parseSyncIds(value.digits);
      const syncID = ids === undefined ? account.syncID : ids.length > 0 ? ids : null;

      if (
        syncID !== account.syncID ||
        title !== account.title ||
        value.inBalance !== account.inBalance ||
        savings !== account.savings ||
        value.archive !== account.archive
      ) {
        try {
          await saveAccount.mutateAsync({
            ...account,
            title,
            savings,
            syncID,
            inBalance: value.inBalance,
            archive: value.archive,
          });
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
        <div className="flex flex-col gap-3">
          {(
            [
              { name: "inBalance", label: m.account_include_in_balance() },
              ...(savingsFlagEditable
                ? [{ name: "savings" as const, label: m.account_mark_savings() }]
                : []),
              { name: "archive", label: m.accounts_archived() },
            ] as const
          ).map(({ name, label }) => (
            <form.Field key={name} name={name}>
              {(field) => (
                <Field orientation="horizontal">
                  <Checkbox
                    id={id + "-" + name}
                    checked={field.state.value}
                    onCheckedChange={field.handleChange}
                  />
                  <FieldLabel htmlFor={id + "-" + name}>{label}</FieldLabel>
                </Field>
              )}
            </form.Field>
          ))}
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
