import { useSelector } from "@tanstack/react-store";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { savingsSet } from "@aqmoney/core/lib/device-preferences.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { canSelectForSavings } from "../-lib/savings.ts";

// Which accounts count as savings, kept on this device. Unchanged, the set is every account marked
// as savings and every deposit; "Use the default" goes back to that.
export function SavingsSetDialog({
  open,
  onOpenChange,
  ledger,
  savingsIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ledger: Ledger;
  savingsIds: ReadonlySet<string>;
}) {
  const chosen = useSelector(savingsSet.atom);
  const candidates = ledger.accounts.filter(canSelectForSavings);
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(savingsIds);
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    savingsSet.set([...next]);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.savings_set_title()}</DialogTitle>
        </DialogHeader>
        <div className="-mx-3 flex max-h-[60vh] flex-col overflow-y-auto">
          {candidates.map((account) => (
            <Field key={account.id} orientation="horizontal" className="rounded-xl px-3 py-2">
              <Checkbox
                id={`savings-${account.id}`}
                checked={savingsIds.has(account.id)}
                onCheckedChange={(checked) => toggle(account.id, checked)}
              />
              <FieldLabel htmlFor={`savings-${account.id}`} className="flex-1 font-normal">
                <AccountGlyph account={account} savings={account.savings === true} />
                <span className="flex-1 truncate">{account.title}</span>
                <span className="type-label font-normal text-muted-foreground">
                  {ledger.currencyOf(account.instrument).shortTitle}
                </span>
              </FieldLabel>
            </Field>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={chosen === null} onClick={() => savingsSet.set(null)}>
            {m.savings_set_default()}
          </Button>
          <Button onClick={() => onOpenChange(false)}>{m.savings_set_done()}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
