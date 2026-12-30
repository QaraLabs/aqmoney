import { SidebarIcon } from "#/components/icons.tsx";
import { Link, useSearch } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { Fragment } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { convert, formatMoney } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import { selectAccount } from "@aqmoney/core/lib/transaction-filters.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { shownAccounts, sidesOf } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { balanceOf, debtFilters, joinedBalance } from "@aqmoney/core/accounts-panel/panel.ts";
import type { Debt } from "@aqmoney/core/accounts-panel/panel.ts";
import { AccountMenu } from "./account-menu.tsx";
import { useUnfilteredPage } from "./accounts-panel.tsx";
import { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";

// The accounts panel collapsed to a strip (DESIGN.md, Layout): one 48px
// button per account holding its 32px glyph chip, in the panel's groups and order with a short
// divider between groups and no titles or totals. A chip does what the panel's row does (it
// toggles the account filter in the URL), and its hover card gives the name and balance, and for
// another currency the converted amount and its rate date. Debts show one chip per person, as
// the panel shows a row per person, owed to me first, and a chip opens that person's rows on
// Transactions as the row does. Archived accounts are left to the panel.

/** Folds and unfolds the sidebar, shaped as one of its folded links and in one place either way. */
export function PanelToggle({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const caps = useShortcutCaps();
  const label = expanded ? m.sidebar_collapse() : m.sidebar_expand();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="quiet"
            size="sidebar"
            aria-label={label}
            aria-expanded={expanded}
            className="w-auto"
            onClick={onToggle}
          />
        }
      >
        <SidebarIcon />
      </TooltipTrigger>
      <TooltipContent side="right">
        {label}
        <ShortcutKeys keys={caps(shortcuts.togglePanel)} />
      </TooltipContent>
    </Tooltip>
  );
}

export function AccountsStrip() {
  const state = useLedger();
  return <Strip>{state.status === "ready" && <StripGroups ledger={state.ledger} />}</Strip>;
}

function StripGroups({ ledger }: { ledger: Ledger }) {
  const { accounts: selected } = useSearch({ strict: false });
  const unfiltered = useUnfilteredPage();
  const hidden = useSelector(hiddenGroups.atom);
  const locale = useSelector(localeAtom);
  const { groups, debts } = useAccountsPanel(ledger);
  const main = ledger.currencyOf(ledger.currency);

  const debtsHidden = hidden.includes("debts");
  const debtChips = (direction: string, people: ReadonlyArray<Debt>) =>
    people.map((debt) => {
      const name = debt.name || m.accounts_someone();
      return (
        <StripItem
          key={debt.key}
          label={`${name}, ${direction}, ${debtsHidden ? m.amount_hidden() : formatMoney(debt.amount, main, locale)}`}
          // the person's rows on Transactions, as their row in the panel opens them
          render={
            <Button
              variant="quiet"
              size="icon-lg"
              nativeButton={false}
              render={<Link to="/transactions" search={debtFilters(debt)} />}
            />
          }
          chip={<AccountGlyph type="debt" />}
        >
          <StripCardLine title={name}>
            <Amount value={debt.amount} currency={main} hidden={debtsHidden} />
          </StripCardLine>
          <StripCardLine muted title={direction}>
            {!debtsHidden &&
              debt.native.some((value) => value.instrument !== ledger.currency) &&
              debt.native.map((value, i) => (
                <Fragment key={value.instrument}>
                  {i > 0 && ", "}
                  <Amount
                    value={value}
                    currency={ledger.currencyOf(value.instrument)}
                    tone="muted"
                    size="label"
                  />
                </Fragment>
              ))}
          </StripCardLine>
        </StripItem>
      );
    });

  // archived accounts stay in the panel only; a group with nothing to show takes no rule
  return groups.map((group) => {
    const chips =
      group.group === "debts"
        ? [
            ...debtChips(m.accounts_debts_owed_to_me(), debts?.owedToMePeople ?? []),
            ...debtChips(m.accounts_debts_i_owe(), debts?.iOwePeople ?? []),
          ]
        : shownAccounts(group.accounts, ledger.joined).map((account) => {
            const savings = group.group === "savings";
            const sides = sidesOf(account, ledger.joined);
            const ids = sides.map((side) => side.id);
            const { money: value, rateDate } = joinedBalance(
              { main: account, accounts: sides },
              ledger.instruments,
            );
            const currency = ledger.currencyOf(account.instrument);
            const converted =
              account.instrument === ledger.currency
                ? null
                : convert(value, ledger.currency, ledger.instruments);
            const isSelected = ids.some((id) => selected?.includes(id));
            const secret = hidden.includes(group.group);
            return (
              <AccountMenu key={account.id} account={account} ledger={ledger}>
                <StripItem
                  selected={isSelected}
                  label={`${account.title}, ${secret ? m.amount_hidden() : formatMoney(value, currency, locale)}`}
                  render={
                    <Button
                      variant="quiet"
                      size="icon-lg"
                      nativeButton={false}
                      aria-current={isSelected ? "true" : undefined}
                      render={
                        // a loan opens Transactions over all time, as its row in the panel does
                        unfiltered || (group.group === "loans" && !isSelected) ? (
                          <Link to="/transactions" search={{ accounts: ids }} />
                        ) : (
                          <Link to="." search={(prev) => selectAccount(prev, ids)} />
                        )
                      }
                    />
                  }
                  chip={<AccountGlyph account={account} savings={savings} />}
                >
                  <StripCardLine title={account.title}>
                    <BalanceAmount value={value} currency={currency} hidden={secret} />
                  </StripCardLine>
                  {rateDate !== null && (
                    <StripCardLine
                      muted
                      title={m.accounts_strip_rate({
                        currency: currency.shortTitle,
                        date: formatDate(rateDate, locale),
                      })}
                    />
                  )}
                  {sides.length > 1 &&
                    sides.map((side) => (
                      <StripCardLine
                        key={side.id}
                        muted
                        title={ledger.currencyOf(side.instrument).shortTitle}
                      >
                        <Amount
                          value={balanceOf(side)}
                          currency={ledger.currencyOf(side.instrument)}
                          tone={side.balance < 0 && !secret ? "negative" : "muted"}
                          size="label"
                          hidden={secret}
                        />
                      </StripCardLine>
                    ))}
                  {converted && (
                    <StripCardLine
                      muted
                      title={
                        converted.rateDate === null
                          ? m.accounts_strip_in({ currency: main.shortTitle })
                          : m.accounts_strip_rate({
                              currency: main.shortTitle,
                              date: formatDate(converted.rateDate, locale),
                            })
                      }
                    >
                      <Amount
                        value={converted.money}
                        currency={main}
                        tone="muted"
                        size="label"
                        hidden={secret}
                      />
                    </StripCardLine>
                  )}
                </StripItem>
              </AccountMenu>
            );
          });
    if (chips.length === 0) {
      return null;
    }
    return (
      <Fragment key={group.group}>
        <StripDivider />
        {chips}
      </Fragment>
    );
  });
}

function BalanceAmount({
  value,
  currency,
  hidden,
}: {
  value: Money;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  return (
    <Amount
      value={value}
      currency={currency}
      // dots keep no sign, so no red either
      tone={value.units < 0 && !hidden ? "negative" : "plain"}
      hidden={hidden}
    />
  );
}

// ---- slots, shared with /ui-kit ----

/** The account section of the icon rail: a scrolling column of 48px buttons. */
export function Strip({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <ScrollArea className={cn("h-full", className)} {...props}>
      <div data-slot="strip" className="flex flex-col items-center gap-1 pb-3">
        {children}
      </div>
    </ScrollArea>
  );
}

/** The short rule before a group. */
export function StripDivider() {
  return <Separator className="my-2 w-6!" />;
}

/**
 * One account (or person) in the strip: its chip on a 48px button, the selected one on the
 * `selected` square, and a hover card to the right that also opens on keyboard focus.
 */
export function StripItem({
  label,
  chip,
  selected = false,
  render,
  children,
}: {
  /** The accessible name: the account and its balance. */
  label: string;
  chip: React.ReactNode;
  selected?: boolean;
  render: React.ReactElement;
  /** The hover card's lines. */
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={render}
        aria-label={label}
        data-selected={selected || undefined}
        className="shrink-0 data-selected:bg-selected"
      >
        {chip}
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={16} variant="card">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

/** A line of the hover card: a name on the left, a figure on the right. */
export function StripCardLine({
  title,
  muted = false,
  children,
}: {
  title: string;
  muted?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-6",
        muted ? "type-label font-normal text-muted-foreground" : "type-body font-medium",
      )}
    >
      <span className="truncate">{title}</span>
      {children}
    </div>
  );
}
