import { IoAdd, IoClose } from "react-icons/io5";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { amountInputText, evaluateAmount } from "@aqmoney/core/lib/money.ts";
import {
  useReceiptDetails,
  useSaveTransaction,
} from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { receiptFrameUrl } from "@aqmoney/core/transaction-editor/receipt.ts";
import type { Receipt } from "@aqmoney/core/transaction-editor/receipt.ts";
import { splitTotal, splitTransaction } from "@aqmoney/core/transaction-editor/split.ts";
import type { SplitProblem } from "@aqmoney/core/transaction-editor/split.ts";
import { CategoryCombobox } from "./category-combobox.tsx";
import { itemUnits, ReceiptFrame, ReceiptItems } from "./receipt-view.tsx";

interface PartValues {
  readonly key: number;
  readonly amount: string;
  readonly category: string;
  readonly comment: string;
}

const problemText: Record<SplitProblem, () => string> = {
  "amount-not-positive": m.split_problem_not_positive,
  "exceeds-total": m.split_problem_exceeds,
};

// Splits a saved expense or income into parts (DESIGN.md, Editor): what the parts leave stays on
// this transaction, shown live, and each part gets its own amount, category and comment. With a
// receipt, its items sit beside the parts: ticked items can be assigned to a category in one step
// (merging into an existing item-backed part with the same category), unticked individually, or
// cover the whole total across two or more parts. When the items cannot be read, the receipt's
// page stands in.
export function SplitDialog({
  ledger,
  transaction,
  receipt,
  initialSelected,
  open,
  onOpenChange,
  onDone,
}: {
  ledger: Ledger;
  transaction: Transaction;
  receipt: Receipt | null;
  /** Receipt item indexes already ticked before opening the dialog. */
  initialSelected?: ReadonlySet<number>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const save = useSaveTransaction();
  const locale = useSelector(localeAtom);
  const details = useReceiptDetails(receipt?.code ?? null);
  const items = details.data?.items ?? [];
  /** Ticked items not yet in a part. */
  const [selected, setSelected] = useState<ReadonlySet<number>>(
    () => new Set(initialSelected ?? []),
  );
  /** Category picked in the item bar before assigning the selected items to a part. */
  const [assignCategory, setAssignCategory] = useState("");
  /** Item index to the key of the part it went into. */
  const [assigned, setAssigned] = useState<ReadonlyMap<number, number>>(new Map());
  const income = transaction.income > 0;
  const instrument = income ? transaction.incomeInstrument : transaction.outcomeInstrument;
  const currency = ledger.currencyOf(instrument);
  const [first, setFirst] = useState({
    category: transaction.tag?.[0] ?? "",
    comment: transaction.comment ?? "",
  });
  const [parts, setParts] = useState<Array<PartValues>>([
    { key: 1, amount: "", category: "", comment: "" },
  ]);
  const [problem, setProblem] = useState<{ problem: SplitProblem; part: number } | null>(null);

  const amounts = parts.map((p) => evaluateAmount(p.amount) ?? 0);
  const remainder = splitTotal(transaction) - amounts.reduce((sum, units) => sum + units, 0);
  const allAssigned = remainder === 0 && parts.length >= 2;
  const selectedTotal = [...selected].reduce(
    (sum, index) => sum + itemUnits(items[index] ?? { sum: 0 }),
    0,
  );

  const valuesForItems = (indexes: ReadonlyArray<number>) => {
    const sorted = [...indexes].sort((a, b) => a - b);
    const units = sorted.reduce((sum, index) => sum + itemUnits(items[index] ?? { sum: 0 }), 0);
    return {
      amount: amountInputText(units, locale),
      comment: sorted.map((index) => items[index]?.name ?? "").join(", "),
    };
  };

  const partFromSelected = () => {
    const chosen = [...selected].sort((a, b) => a - b);
    if (chosen.length === 0) {
      return;
    }
    // If a category was picked and an item-backed part already uses it, merge these items into it.
    const existing =
      assignCategory !== ""
        ? parts.find((p) => p.category === assignCategory && [...assigned.values()].includes(p.key))
        : undefined;
    if (existing) {
      const merged = [
        ...[...assigned].flatMap(([i, key]) => (key === existing.key ? i : [])),
        ...chosen,
      ];
      const values = valuesForItems(merged);
      setParts((list) => list.map((p) => (p.key === existing.key ? { ...p, ...values } : p)));
      setAssigned(
        (map) => new Map([...map, ...chosen.map((index) => [index, existing.key] as const)]),
      );
    } else {
      const values = valuesForItems(chosen);
      // An untouched part takes the items; otherwise they make a new one.
      const blank = parts.find(
        (p) => p.amount === "" && p.comment === "" && ![...assigned.values()].includes(p.key),
      );
      const key = blank?.key ?? Math.max(...parts.map((p) => p.key)) + 1;
      setParts((list) =>
        blank
          ? list.map((p) =>
              p.key === key ? { ...p, category: assignCategory || p.category, ...values } : p,
            )
          : [...list, { key, category: assignCategory, ...values }],
      );
      setAssigned((map) => new Map([...map, ...chosen.map((index) => [index, key] as const)]));
    }
    setSelected(new Set());
    setAssignCategory("");
    setProblem(null);
  };

  const unassignItem = (index: number) => {
    const partKey = assigned.get(index);
    if (partKey === undefined) {
      return;
    }
    const nextAssigned = new Map(assigned);
    nextAssigned.delete(index);
    const remaining = [...nextAssigned].flatMap(([i, key]) => (key === partKey ? i : []));
    setAssigned(nextAssigned);
    setProblem(null);
    if (remaining.length > 0) {
      const values = valuesForItems(remaining);
      setParts((list) => list.map((p) => (p.key === partKey ? { ...p, ...values } : p)));
    } else {
      setParts((list) =>
        list.length > 1
          ? list.filter((p) => p.key !== partKey)
          : list.map((p) =>
              p.key === partKey ? { ...p, amount: "", category: "", comment: "" } : p,
            ),
      );
    }
  };

  const removePart = (key: number) => {
    setParts((list) => list.filter((p) => p.key !== key));
    setAssigned((map) => new Map([...map].filter(([, part]) => part !== key)));
  };

  const update = (key: number, change: Partial<PartValues>) => {
    setProblem(null);
    setParts((list) => list.map((p) => (p.key === key ? { ...p, ...change } : p)));
  };

  const labelOfPart = (key: number) => {
    const index = parts.findIndex((p) => p.key === key);
    const part = parts[index];
    const categoryTitle = part?.category ? ledger.tagsById.get(part.category)?.title : undefined;
    return categoryTitle ?? m.split_item_in_part({ number: index + 1 });
  };

  const submit = () => {
    const result = splitTransaction(
      transaction,
      first,
      parts.map((p, index) => ({
        amount: amounts[index] ?? 0,
        category: p.category,
        comment: p.comment,
      })),
    );
    if (!result.ok) {
      return setProblem(result);
    }
    save.mutate(result.rows, {
      onError: () =>
        toast.add({ title: m.split_failed(), description: m.editor_undone(), type: "error" }),
    });
    onOpenChange(false);
    onDone();
  };

  const hasReceiptPane =
    receipt !== null &&
    (details.isPending || details.isSuccess || receiptFrameUrl(receipt) !== null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={
          hasReceiptPane
            ? "max-h-[92dvh] overflow-y-auto sm:max-w-4xl md:grid-cols-2 md:grid-rows-[auto_1fr]"
            : "max-h-[90dvh] overflow-y-auto"
        }
      >
        <DialogHeader className="md:col-span-2">
          <DialogTitle>{m.split_title()}</DialogTitle>
          <DialogDescription>{m.split_description()}</DialogDescription>
        </DialogHeader>
        {receipt && (details.isPending || details.isSuccess) ? (
          <section className="flex min-h-0 flex-col gap-3">
            <div>
              <h3 className="type-body font-medium text-foreground">{m.split_items()}</h3>
              <p className="type-label text-muted-foreground">{m.split_items_hint()}</p>
            </div>
            <ReceiptItems
              code={receipt.code}
              ledger={ledger}
              instrument={instrument}
              selection={{
                idPrefix: "split-receipt-item",
                selected,
                assigned: new Map([...assigned].map(([index, key]) => [index, labelOfPart(key)])),
                onToggle: (index) =>
                  setSelected((set) => {
                    const next = new Set(set);
                    if (!next.delete(index)) {
                      next.add(index);
                    }
                    return next;
                  }),
                onUnassign: unassignItem,
              }}
            />
            {details.isSuccess && (
              <div className="flex flex-col gap-2 rounded-2xl bg-muted p-3">
                <div className="flex items-center justify-between gap-2 type-label text-muted-foreground">
                  <span>{m.split_selected_count({ count: selected.size })}</span>
                  {selected.size > 0 && (
                    <Amount
                      value={{ units: selectedTotal, instrument }}
                      currency={currency}
                      size="label"
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-40 flex-1">
                    <CategoryCombobox
                      aria-label={m.editor_category()}
                      ledger={ledger}
                      income={income}
                      value={assignCategory}
                      onValueChange={setAssignCategory}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={selected.size === 0}
                    onClick={partFromSelected}
                  >
                    <IoAdd data-icon="inline-start" />
                    {m.split_from_items({ count: selected.size })}
                  </Button>
                </div>
              </div>
            )}
          </section>
        ) : (
          receipt?.url &&
          !details.isPending && <ReceiptFrame receipt={receipt} className="max-md:h-80" />
        )}
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            // React bubbles through the dialog's portal into the editor's own form
            event.stopPropagation();
            submit();
          }}
        >
          {allAssigned ? (
            <div className="flex items-center justify-between rounded-2xl bg-muted px-4 py-3">
              <span className="type-label text-muted-foreground">{m.split_all_assigned()}</span>
              <Amount
                value={{ units: 0, instrument }}
                currency={currency}
                tone="muted"
                size="label"
              />
            </div>
          ) : (
            <Field data-invalid={problem?.problem === "exceeds-total" ? true : undefined}>
              <FieldLabel htmlFor="split-first-category" className="justify-between">
                {m.split_remainder()}
                <Amount
                  value={{ units: remainder, instrument }}
                  currency={currency}
                  tone={remainder > 0 ? "plain" : "negative"}
                  size="label"
                />
              </FieldLabel>
              <CategoryCombobox
                id="split-first-category"
                ledger={ledger}
                income={income}
                value={first.category}
                onValueChange={(category) => setFirst((f) => ({ ...f, category }))}
              />
              {problem?.problem === "exceeds-total" && (
                <FieldError>{problemText["exceeds-total"]()}</FieldError>
              )}
            </Field>
          )}

          {parts.map((part, index) => {
            const number = index + 1;
            const invalid = problem?.problem === "amount-not-positive" && problem.part === number;
            return (
              <Field key={part.key} data-invalid={invalid ? true : undefined}>
                <div className="flex items-center justify-between">
                  <FieldLabel htmlFor={`split-amount-${part.key}`}>
                    {m.split_part({ number })}
                  </FieldLabel>
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon-sm"
                    aria-label={m.split_remove_part({ number })}
                    disabled={parts.length === 1}
                    onClick={() => removePart(part.key)}
                  >
                    <IoClose />
                  </Button>
                </div>
                <div className="grid grid-cols-[7rem_1fr] gap-2">
                  <Input
                    id={`split-amount-${part.key}`}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    // the first part's amount is the first thing to type when splitting manually
                    autoFocus={index === 0 && !receipt}
                    value={part.amount}
                    aria-invalid={invalid ? true : undefined}
                    onChange={(event) => update(part.key, { amount: event.target.value })}
                  />
                  <CategoryCombobox
                    aria-label={m.editor_category()}
                    ledger={ledger}
                    income={income}
                    value={part.category}
                    onValueChange={(category) => update(part.key, { category })}
                  />
                </div>
                <Input
                  aria-label={m.editor_comment()}
                  placeholder={m.editor_comment_placeholder()}
                  value={part.comment}
                  onChange={(event) => update(part.key, { comment: event.target.value })}
                />
                {invalid && <FieldError>{problemText["amount-not-positive"]()}</FieldError>}
              </Field>
            );
          })}

          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setParts((list) => [
                ...list,
                {
                  key: Math.max(...list.map((p) => p.key)) + 1,
                  amount: "",
                  category: "",
                  comment: "",
                },
              ])
            }
          >
            <IoAdd data-icon="inline-start" />
            {m.split_add()}
          </Button>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {m.cancel()}
            </Button>
            <Button type="submit">{m.split_action()}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
