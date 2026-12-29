import { IoGitMerge, IoTrash } from "react-icons/io5";
import { useForm } from "@tanstack/react-form";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  EditorSheet,
  EditorSheetBody,
  EditorSheetFooter,
  EditorSheetHeader,
} from "#/components/editor-sheet.tsx";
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
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useFilterCounts } from "#/hooks/use-filter-counts.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import {
  useDeleteMerchant,
  useMergeMerchant,
  useSaveMerchant,
} from "@aqmoney/core/shared/api/zenmoney/merchants.ts";
import type { Merchant } from "@aqmoney/core/shared/api/zenmoney/merchants.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

const route = getRouteApi("/(app)/settings/payees/");

// The payee editor (DESIGN.md, Categories and payees): its name, how many transactions use it,
// then Delete and Merge, each confirmed with what it does to those transactions.
export function PayeeEditor({ ledger }: { ledger: Ledger }) {
  const { open } = route.useSearch();
  const navigate = route.useNavigate();
  // A deleted or merged payee disappears while its editor is still closing: close once.
  const closing = useRef(false);
  useEffect(() => {
    closing.current = false;
  }, [open]);
  if (!open) {
    return null;
  }

  const close = () => {
    if (closing.current) {
      return;
    }
    closing.current = true;
    void navigate({ search: (prev) => ({ ...prev, open: undefined }) });
  };
  const merchant = ledger.merchantsById.get(open);
  // an old link, or a payee deleted on another device: the list is what the reader sees next
  if (!merchant) {
    return <Gone onClose={close} />;
  }
  return (
    <EditorSheet onClose={close}>
      <PayeeForm key={open} ledger={ledger} merchant={merchant} onClose={close} />
    </EditorSheet>
  );
}

function PayeeForm({
  ledger,
  merchant,
  onClose,
}: {
  ledger: Ledger;
  merchant: Merchant;
  onClose: () => void;
}) {
  const caps = useShortcutCaps();
  const save = useSaveMerchant();
  const transactions = useTransactions().data;
  const counts = useFilterCounts(ledger);
  // what Merge and Delete rewrite: the transactions linked to the record itself
  const count = transactions?.filter((t) => t.merchant === merchant.id).length ?? 0;

  const form = useForm({
    defaultValues: { title: merchant.title },
    onSubmit: ({ value }) => {
      const title = value.title.trim();
      if (title !== merchant.title) {
        // saved here at once; ZenMoney is told in the background, and a refusal undoes it here too
        save.mutate(
          { ...merchant, title },
          {
            onError: () =>
              toast.add({
                title: m.editor_save_failed(),
                description: m.editor_undone(),
                type: "error",
              }),
          },
        );
      }
      onClose();
    },
  });

  useHotkey(shortcuts.save, () => void form.handleSubmit());

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      aria-label={m.payee_edit()}
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <EditorSheetHeader onClose={onClose}>{m.payee_edit()}</EditorSheetHeader>
      <EditorSheetBody>
        <FieldGroup className="gap-5">
          <form.Field
            name="title"
            validators={{
              onSubmit: ({ value }) => (value.trim() ? undefined : m.name_required()),
            }}
          >
            {(field) => {
              const error = field.state.meta.errors.find((e) => typeof e === "string");
              return (
                <Field data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor="payee-title">{m.name_label()}</FieldLabel>
                  <Input
                    id="payee-title"
                    autoComplete="off"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                    aria-describedby="payee-usage"
                  />
                  {error ? (
                    <FieldError>{error}</FieldError>
                  ) : (
                    counts && (
                      <FieldDescription id="payee-usage">
                        {m.usage_transactions({ count: counts.payee(merchant.title) })}
                      </FieldDescription>
                    )
                  )}
                </Field>
              );
            }}
          </form.Field>
          {/* rarer than a save and not undone by one, so out of the footer's reach */}
          <FieldSeparator />
          <MergePayee merchant={merchant} count={count} ledger={ledger} onDone={onClose} />
        </FieldGroup>
      </EditorSheetBody>
      <EditorSheetFooter>
        <DeletePayee merchant={merchant} count={count} onDone={onClose} />
        <Button type="submit" className="ml-auto" disabled={save.isPending}>
          {m.editor_save()}
          <ShortcutKeys keys={caps(shortcuts.save)} />
        </Button>
      </EditorSheetFooter>
    </form>
  );
}

function DeletePayee({
  merchant,
  count,
  onDone,
}: {
  merchant: Merchant;
  count: number;
  onDone: () => void;
}) {
  const remove = useDeleteMerchant();
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button type="button" variant="destructive" />}>
        <IoTrash data-icon="inline-start" />
        {m.editor_delete()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.confirm_delete_title({ name: merchant.title })}</AlertDialogTitle>
          <AlertDialogDescription>
            {m.payee_delete_description({ count, name: merchant.title })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              onDone();
              remove.mutate(merchant, {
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

function MergePayee({
  merchant,
  count,
  ledger,
  onDone,
}: {
  merchant: Merchant;
  count: number;
  ledger: Ledger;
  onDone: () => void;
}) {
  const locale = useSelector(localeAtom);
  const merge = useMergeMerchant();
  const [targetId, setTargetId] = useState<string | null>(null);
  const targets = useMemo(
    () =>
      ledger.merchants
        .filter((t) => t.id !== merchant.id)
        .sort((a, b) => a.title.localeCompare(b.title, locale)),
    [ledger.merchants, merchant.id, locale],
  );
  const target = targetId === null ? undefined : ledger.merchantsById.get(targetId);
  if (targets.length === 0) {
    return null;
  }

  return (
    <AlertDialog onOpenChange={(open) => !open && setTargetId(null)}>
      <AlertDialogTrigger render={<Button type="button" variant="outline" className="w-fit" />}>
        <IoGitMerge data-icon="inline-start" />
        {m.merge_into()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.payee_merge_title({ name: merchant.title })}</AlertDialogTitle>
          <AlertDialogDescription>
            {m.payee_merge_description({ count, name: merchant.title })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field>
          <FieldLabel htmlFor="payee-merge-target">{m.merge_target()}</FieldLabel>
          <Combobox
            items={targets.map((t) => t.id)}
            itemToStringLabel={(id: string) => ledger.merchantsById.get(id)?.title ?? ""}
            value={targetId}
            onValueChange={(next: string | null) => setTargetId(next)}
          >
            <ComboboxInput
              id="payee-merge-target"
              placeholder={m.payee_merge_placeholder()}
              className="w-full"
            />
            <ComboboxContent>
              <ComboboxEmpty>{m.payee_merge_empty()}</ComboboxEmpty>
              <ComboboxList>
                {(id: string) => (
                  <ComboboxItem key={id} value={id}>
                    {ledger.merchantsById.get(id)?.title}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </Field>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            disabled={!target}
            onClick={() => {
              if (!target) {
                return;
              }
              onDone();
              merge.mutate(
                { source: merchant, target },
                {
                  onError: () =>
                    toast.add({
                      title: m.merge_failed(),
                      description: m.editor_undone(),
                      type: "error",
                    }),
                },
              );
            }}
          >
            {m.merge_confirm()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
