import { PlusIcon, XIcon } from "@phosphor-icons/react";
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
import type { Ledger } from "#/hooks/use-ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { amountInputText, evaluateAmount } from "#/lib/money.ts";
import {
  useReceiptDetails,
  useSaveTransaction,
  type Transaction,
} from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { receiptFrameUrl, type Receipt } from "../lib/receipt.ts";
import { splitTotal, splitTransaction, type SplitProblem } from "../lib/split.ts";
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
// receipt, its items sit beside the parts: ticked items become a part, their total its amount
// and their names its comment. When the items cannot be read, the receipt's page stands in.
export function SplitDialog({
  ledger,
  transaction,
  receipt,
  open,
  onOpenChange,
  onDone,
}: {
  ledger: Ledger;
  transaction: Transaction;
  receipt: Receipt | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const save = useSaveTransaction();
  const locale = useSelector(localeAtom);
  const details = useReceiptDetails(receipt?.code ?? null);
  const items = details.data?.items ?? [];
  /** Ticked items not yet in a part. */
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  /** Item index to the key of the part it went into. */
  const [assigned, setAssigned] = useState<ReadonlyMap<number, number>>(new Map());
  const income = transaction.income > 0;
  const instrument = income ? transaction.incomeInstrument : transaction.outcomeInstrument;
  const currency = ledger.currencyOf(instrument);
  const [first, setFirst] = useState({
    category: transaction.tag?.[0] ?? "",
    comment: transaction.comment ?? "",
  });
  const [parts, setParts] = useState<PartValues[]>([
    { key: 1, amount: "", category: "", comment: "" },
  ]);
  const [problem, setProblem] = useState<{ problem: SplitProblem; part: number } | null>(null);

  const amounts = parts.map((p) => evaluateAmount(p.amount) ?? 0);
  const remainder = splitTotal(transaction) - amounts.reduce((sum, units) => sum + units, 0);
  const numberOf = (key: number) => parts.findIndex((p) => p.key === key) + 1;

  const partFromSelected = () => {
    const chosen = [...selected].sort((a, b) => a - b);
    const units = chosen.reduce((sum, index) => sum + itemUnits(items[index] ?? { sum: 0 }), 0);
    const values = {
      amount: amountInputText(units, locale),
      comment: chosen.map((index) => items[index]?.name ?? "").join(", "),
    };
    // an untouched part takes the items; otherwise they make a new one
    const blank = parts.find(
      (p) => p.amount === "" && p.comment === "" && ![...assigned.values()].includes(p.key),
    );
    const key = blank?.key ?? Math.max(...parts.map((p) => p.key)) + 1;
    setParts((list) =>
      blank
        ? list.map((p) => (p.key === key ? { ...p, ...values } : p))
        : [...list, { key, category: "", ...values }],
    );
    setAssigned((map) => new Map([...map, ...chosen.map((index) => [index, key] as const)]));
    setSelected(new Set());
    setProblem(null);
  };

  const removePart = (key: number) => {
    setParts((list) => list.filter((p) => p.key !== key));
    setAssigned((map) => new Map([...map].filter(([, part]) => part !== key)));
  };

  const update = (key: number, change: Partial<PartValues>) => {
    setProblem(null);
    setParts((list) => list.map((p) => (p.key === key ? { ...p, ...change } : p)));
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
    if (!result.ok) return setProblem(result);
    save.mutate(result.rows, {
      onError: () =>
        toast.add({ title: m.split_failed(), description: m.editor_undone(), type: "error" }),
    });
    onOpenChange(false);
    onDone();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={
          receipt && (details.isSuccess || receiptFrameUrl(receipt))
            ? "max-h-[92dvh] overflow-y-auto sm:max-w-4xl md:grid-cols-2 md:grid-rows-[auto_1fr]"
            : "max-h-[90dvh] overflow-y-auto"
        }
      >
        <DialogHeader className="md:col-span-2">
          <DialogTitle>{m.split_title()}</DialogTitle>
          <DialogDescription>{m.split_description()}</DialogDescription>
        </DialogHeader>
        {receipt && details.isSuccess ? (
          <section className="flex min-h-0 flex-col gap-2">
            <h3 className="type-body font-medium text-foreground">{m.split_items()}</h3>
            <p className="type-label text-muted-foreground">{m.split_items_hint()}</p>
            <ReceiptItems
              code={receipt.code}
              ledger={ledger}
              instrument={instrument}
              selection={{
                selected,
                assigned: new Map([...assigned].map(([index, key]) => [index, numberOf(key)])),
                onToggle: (index) =>
                  setSelected((set) => {
                    const next = new Set(set);
                    if (!next.delete(index)) next.add(index);
                    return next;
                  }),
              }}
            />
            <Button
              type="button"
              variant="secondary"
              className="self-start"
              disabled={selected.size === 0}
              onClick={partFromSelected}
            >
              <PlusIcon data-icon="inline-start" />
              {m.split_from_items({ count: selected.size })}
            </Button>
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
                    <XIcon />
                  </Button>
                </div>
                <div className="grid grid-cols-[7rem_1fr] gap-2">
                  <Input
                    id={`split-amount-${part.key}`}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    // the first part's amount is the first thing to type
                    autoFocus={index === 0}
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
            <PlusIcon data-icon="inline-start" />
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
