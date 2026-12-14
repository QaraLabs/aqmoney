import { PencilSimpleIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { savingsSet } from "#/lib/device-preferences.ts";
import { m } from "#/shared/i18n/messages.js";

import type { SavingsAccountRow } from "../-lib/savings.ts";

// Accounts (DESIGN.md, Savings 5): one row per savings account with its balance in its own
// currency, the largest by value first. A row opens what the balance is worth, its history and what
// changed it (`AccountSheetBody`). Archived accounts are hidden until asked for.

export function SavingsAccounts({
  rows,
  opened,
  ledger,
  hidden,
  onEdit,
}: {
  rows: readonly SavingsAccountRow[];
  /** The account open in its sheet. */
  opened: string | undefined;
  ledger: Ledger;
  hidden: boolean;
  onEdit: () => void;
}) {
  const [showArchived, setShowArchived] = useState(false);
  const hasArchived = rows.some((r) => r.account.archive);
  const shown = showArchived ? rows : rows.filter((r) => !r.account.archive);
  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle>{m.savings_accounts()}</CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" className="-my-1.5 -mr-3.5" onClick={onEdit}>
            <PencilSimpleIcon data-icon="inline-start" />
            {m.savings_set_edit()}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="px-3">
        <ul>
          {shown.map(({ account, native }) => (
            <li key={account.id}>
              <Row
                dimmed={account.archive}
                selected={opened === account.id}
                render={
                  <Link
                    from="/savings/"
                    to="/savings"
                    search={(prev) => ({ ...prev, open: account.id, bucket: undefined })}
                  />
                }
              >
                <AccountGlyph type={account.type} company={account.company} savings />
                <RowContent>
                  <RowTitle>{account.title}</RowTitle>
                  {account.archive && <RowDescription>{m.accounts_archived()}</RowDescription>}
                </RowContent>
                <RowTrailing>
                  <Amount
                    value={native}
                    currency={ledger.currencyOf(native.instrument)}
                    hidden={hidden}
                  />
                </RowTrailing>
              </Row>
            </li>
          ))}
        </ul>
        {hasArchived && (
          <div className="mt-2">
            <ArchivedToggle open={showArchived} onChange={setShowArchived} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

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
  const candidates = ledger.accounts.filter((a) => a.type !== "debt");
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(savingsIds);
    if (checked) next.add(id);
    else next.delete(id);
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
                <AccountGlyph
                  type={account.type}
                  company={account.company}
                  savings={account.savings === true}
                />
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
