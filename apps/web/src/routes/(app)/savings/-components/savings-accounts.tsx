import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { money as paint } from "#/components/charts/chart-theme.ts";
import { Sparkline } from "#/components/charts/sparkline.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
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
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { CurrencyInfo } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import type { SavingsAccountRow } from "../-lib/savings.ts";

// Accounts (DESIGN.md, Savings 5): one row per savings account with its native balance, its value
// in the display currency, its share of the total, its change over the period in the header and its trend. A
// card too narrow for the table (a phone, a narrow window) shows a two-line row per account
// instead of squeezing the figures. Archived accounts are hidden until asked for.

export function SavingsAccounts({
  rows,
  ledger,
  currency,
  hidden,
  onEdit,
}: {
  rows: readonly SavingsAccountRow[];
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
  onEdit: () => void;
}) {
  const locale = useSelector(localeAtom);
  const [showArchived, setShowArchived] = useState(false);
  const hasArchived = rows.some((r) => r.account.archive);
  const shown = showArchived ? rows : rows.filter((r) => !r.account.archive);
  const currencies = new Set(shown.map((r) => r.account.instrument)).size;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.savings_accounts()}</CardTitle>
        <CardAction className="flex items-center gap-3">
          <span className="type-label font-normal text-muted-foreground max-sm:hidden">
            {m.savings_accounts_count({ accounts: shown.length, currencies })}
          </span>
          <Button variant="ghost" size="sm" className="-my-1.5 -mr-3.5" onClick={onEdit}>
            <PencilSimpleIcon data-icon="inline-start" />
            {m.savings_set_edit()}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="@container px-3">
        {/* A narrow card gets one two-line row per account instead of a squeezed table. */}
        <div className="flex flex-col @3xl:hidden">
          {shown.map((row) => (
            <Row key={row.account.id} density="compact" dimmed={row.account.archive}>
              <AccountGlyph type={row.account.type} company={row.account.company} savings />
              <RowContent>
                <RowTitle>{row.account.title}</RowTitle>
                <RowDescription>
                  <ValuedAmount
                    value={row.value}
                    rates={row.rates}
                    currency={currency}
                    tone="muted"
                    size="label"
                    hidden={hidden}
                  />
                  {row.share === null ? "" : ` · ${formatPercent(row.share, locale)}`}
                  {row.account.archive ? ` · ${m.accounts_archived()}` : ""}
                </RowDescription>
              </RowContent>
              <RowTrailing>
                <Amount
                  value={row.native}
                  currency={ledger.currencyOf(row.native.instrument)}
                  hidden={hidden}
                />
                <Amount
                  value={row.change}
                  currency={currency}
                  tone={row.change.units < 0 ? "negative" : "savings"}
                  size="label"
                  signed
                  hidden={hidden}
                />
              </RowTrailing>
            </Row>
          ))}
        </div>
        <div className="hidden @3xl:block">
          {/* The name takes what is left; each figure column has one width, right-aligned with its
              head, in tabular numerals; the sparkline has its own column. */}
          <table className="w-full table-fixed border-separate border-spacing-0 type-body">
            <colgroup>
              <col />
              <col className="w-40" />
              <col className="w-40" />
              <col className="w-36" />
              <col className="w-40" />
              <col className="w-32" />
            </colgroup>
            <thead>
              <tr className="type-label text-muted-foreground *:px-3 *:pb-2 *:text-right *:align-top *:font-normal">
                <th className="text-left!">{m.savings_col_account()}</th>
                <th>{m.savings_col_balance()}</th>
                <th>{m.savings_col_in({ currency: currency.shortTitle })}</th>
                <th>{m.savings_col_share()}</th>
                <th>{m.savings_col_change()}</th>
                <th>
                  <span className="sr-only">{m.savings_col_trend()}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const share = row.share ?? 0;
                return (
                  <tr
                    key={row.account.id}
                    className="*:h-row *:px-3 *:text-right *:align-middle *:tabular-nums"
                  >
                    <td className="text-left!">
                      <div className="flex min-w-0 items-center gap-3">
                        <AccountGlyph
                          type={row.account.type}
                          company={row.account.company}
                          savings
                        />
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate">{row.account.title}</span>
                          <span className="truncate type-label font-normal text-muted-foreground">
                            {[
                              ledger.currencyOf(row.account.instrument).shortTitle,
                              row.account.percent
                                ? formatPercent(row.account.percent / 100, locale)
                                : null,
                              row.account.archive ? m.accounts_archived() : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Amount
                        value={row.native}
                        currency={ledger.currencyOf(row.native.instrument)}
                        hidden={hidden}
                      />
                    </td>
                    <td>
                      <ValuedAmount
                        value={row.value}
                        rates={row.rates}
                        currency={currency}
                        tone="muted"
                        hidden={hidden}
                      />
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-3">
                        <span
                          aria-hidden
                          className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted"
                        >
                          <span
                            className="block h-full rounded-full bg-savings"
                            style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }}
                          />
                        </span>
                        <span className="w-10 type-label font-normal text-muted-foreground">
                          {row.share === null ? "" : formatPercent(row.share, locale)}
                        </span>
                      </div>
                    </td>
                    <td>
                      <Amount
                        value={row.change}
                        currency={currency}
                        tone={row.change.units < 0 ? "negative" : "savings"}
                        signed
                        hidden={hidden}
                      />
                    </td>
                    <td>
                      <Sparkline
                        values={row.sparkline}
                        color={paint.savings}
                        className="ml-auto w-full"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {hasArchived && (
          <Button
            variant="ghost"
            size="sm"
            className="mt-2 self-start"
            aria-expanded={showArchived}
            onClick={() => setShowArchived(!showArchived)}
          >
            {showArchived ? m.savings_archived_hide() : m.savings_archived_show()}
          </Button>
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
