import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { CategoryCombobox } from "#/features/transaction-editor/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import { useSaveTransaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { bulkEdit } from "../-lib/bulk-edit.ts";

const anyCategory = (t: Tag) => !t.archive && (t.showIncome || t.showOutcome);

// Sets one category, one payee or both on the selected income and expenses (DESIGN.md,
// Transactions). A field left empty keeps what each row has.
export function BulkEditDialog({
  ledger,
  transactions,
  open,
  onOpenChange,
  onSaved,
}: {
  ledger: Ledger;
  /** The selected rows, as they were when Change was pressed. */
  transactions: ReadonlyArray<Transaction>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const save = useSaveTransaction();
  const locale = useSelector(localeAtom);
  const [category, setCategory] = useState("");
  const [merchant, setMerchant] = useState("");
  const merchants = useMemo(
    () =>
      new Map(
        [...ledger.merchants]
          .sort((a, b) => a.title.localeCompare(b.title, locale))
          .map((x) => [x.id, x.title] as const),
      ),
    [ledger.merchants, locale],
  );
  const rows = bulkEdit(transactions, {
    category: category || undefined,
    merchant: ledger.merchantsById.get(merchant),
  });

  const apply = () => {
    save.mutate(rows, {
      onError: () =>
        toast.add({ title: m.bulk_failed(), description: m.editor_undone(), type: "error" }),
    });
    onOpenChange(false);
    setCategory("");
    setMerchant("");
    onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.bulk_title()}</DialogTitle>
          <DialogDescription>{m.bulk_description()}</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="bulk-category">{m.editor_category()}</FieldLabel>
            <CategoryCombobox
              id="bulk-category"
              ledger={ledger}
              offered={anyCategory}
              value={category}
              onValueChange={setCategory}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="bulk-payee">{m.editor_payee()}</FieldLabel>
            <Combobox
              items={[...merchants.keys()]}
              itemToStringLabel={(id: string) => merchants.get(id) ?? ""}
              value={merchant || null}
              onValueChange={(next: string | null) => setMerchant(next ?? "")}
            >
              <ComboboxInput id="bulk-payee" showClear={Boolean(merchant)} className="w-full" />
              <ComboboxContent>
                <ComboboxEmpty>{m.bulk_payee_empty()}</ComboboxEmpty>
                <ComboboxList>
                  {(id: string) => (
                    <ComboboxItem key={id} value={id}>
                      {merchants.get(id)}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m.cancel()}
          </Button>
          <Button disabled={rows.length === 0 || (!category && !merchant)} onClick={apply}>
            {m.bulk_apply()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
