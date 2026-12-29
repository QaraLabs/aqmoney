import { useSelector } from "@tanstack/react-store";
import { useId, useState } from "react";

import { AmountInput } from "#/components/money/amount-input.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldDescription, FieldLabel } from "#/components/ui/field.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { CategoryCombobox } from "#/features/transaction-editor/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { amountInputText, toUnits } from "@aqmoney/core/lib/money.ts";
import { isoDate } from "@aqmoney/core/lib/month.ts";
import { useSaveAccount } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { sidesOf } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { useSaveTransaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import {
  adjustmentTo,
  canSetWithoutAdjustment,
  parseBalance,
  withBalance,
} from "@aqmoney/core/accounts-panel/set-balance.ts";

const MODES = ["adjust", "silent"] as const;
const VISIBILITY = ["general", "personal"] as const;

const onError = () =>
  toast.add({ title: m.editor_save_failed(), description: m.editor_undone(), type: "error" });

/** Asks what the account actually holds, and whether the difference is recorded as a transaction. */
export function BalanceDialog({
  account,
  ledger,
  onClose,
}: {
  account: Account;
  ledger: Ledger;
  onClose: () => void;
}) {
  const locale = useSelector(localeAtom);
  const saveAccount = useSaveAccount();
  const saveTransaction = useSaveTransaction();
  const [text, setText] = useState(() => amountInputText(toUnits(account.balance), locale));
  const [mode, setMode] = useState<(typeof MODES)[number]>("adjust");
  const [category, setCategory] = useState("");
  const categoryId = useId();
  const currency = ledger.currencyOf(account.instrument);
  const target = parseBalance(text);
  const difference = target === null ? 0 : target - toUnits(account.balance);

  // an account nobody shares has no one to hide from; the server keeps a personal one's name only for the others
  const shared = ledger.users.length > 1;
  const visibility = account.role === ledger.user.id ? "personal" : "general";
  const setVisibility = (next: (typeof VISIBILITY)[number]) =>
    saveAccount.mutate(
      // a joined account is seen whole or not at all
      sidesOf(account, ledger.joined).map((side) => ({
        ...side,
        role: next === "personal" ? ledger.user.id : null,
      })),
      {
        onError: () =>
          toast.add({
            title: m.editor_save_failed(),
            description: m.editor_undone(),
            type: "error",
          }),
      },
    );

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (target === null || difference === 0) {
      return;
    }
    // saved here at once; the server is told in the background, and a refusal undoes it here too
    if (mode === "silent") {
      saveAccount.mutate(withBalance(account, target), { onError });
    } else {
      saveTransaction.mutate(
        adjustmentTo(account, target, {
          user: ledger.user.id,
          date: isoDate(new Date()),
          category,
          comment: m.balance_comment(),
        }),
        { onError },
      );
    }
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{account.title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-5">
          <div className="flex flex-col items-center gap-1">
            <AmountInput
              aria-label={m.balance_actual()}
              aria-invalid={target === null || undefined}
              currency={currency.shortTitle}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onFocus={(event) => event.target.select()}
              autoFocus
            />
            <span className="type-label text-muted-foreground">
              {m.balance_difference()}{" "}
              <Amount
                value={{ units: difference, instrument: account.instrument }}
                currency={currency}
                tone="muted"
                size="label"
                signed
              />
            </span>
          </div>
          {canSetWithoutAdjustment(account) && (
            <SegmentedControl
              aria-label={m.balance_mode()}
              value={mode}
              values={MODES}
              onValueChange={setMode}
              className="self-center"
            >
              <ToggleGroupItem value="adjust">{m.balance_mode_adjust()}</ToggleGroupItem>
              <ToggleGroupItem value="silent">{m.balance_mode_silent()}</ToggleGroupItem>
            </SegmentedControl>
          )}
          {shared && (
            <Field>
              <FieldLabel>{m.account_visibility()}</FieldLabel>
              <SegmentedControl
                aria-label={m.account_visibility()}
                value={visibility}
                values={VISIBILITY}
                onValueChange={setVisibility}
                className="self-start"
              >
                <ToggleGroupItem value="general">{m.account_visibility_general()}</ToggleGroupItem>
                <ToggleGroupItem value="personal">
                  {m.account_visibility_personal()}
                </ToggleGroupItem>
              </SegmentedControl>
              <FieldDescription>{m.account_visibility_description()}</FieldDescription>
            </Field>
          )}
          {mode === "adjust" ? (
            <Field>
              <FieldLabel htmlFor={categoryId}>{m.editor_category()}</FieldLabel>
              <CategoryCombobox
                id={categoryId}
                ledger={ledger}
                income={difference > 0}
                value={category}
                onValueChange={setCategory}
              />
            </Field>
          ) : (
            <FieldDescription>{m.balance_silent_description()}</FieldDescription>
          )}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              {m.cancel()}
            </Button>
            <Button type="submit" disabled={difference === 0}>
              {m.editor_save()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
