import { Link, useMatchRoute, useSearch } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  CaretDownIcon,
  ChartPieSliceIcon,
  EyeIcon,
  EyeSlashIcon,
  MinusCircleIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { cn } from "cn";
import { Fragment, useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import { LayoutMenu } from "#/components/layout-menu.tsx";
import { usePanelParts, useShown } from "#/components/layout-parts.ts";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import {
  archivedShown,
  collapsedGroups,
  hiddenGroups,
  setGroupHidden,
} from "#/lib/device-preferences.ts";
import { useTouchPrimary } from "#/hooks/use-touch-primary.tsx";
import { currencyName } from "#/lib/currency-name.ts";
import { formatDate } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { selectAccount } from "#/lib/transaction-filters.ts";
import { hideGroupShortcut, useShortcutCaps } from "#/lib/shortcuts.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { otherHolder, type Account, type AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { shownAccounts, type JoinedAccount } from "#/shared/api/zenmoney/joined-accounts.ts";
import { userName } from "#/shared/api/zenmoney/user.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { roundUnits, SCALE, type Money } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  balanceOf,
  debtFilters,
  joinedBalance,
  outOfBalance,
  type Debt,
  type Debts,
  type PanelGroup,
} from "../lib/panel.ts";
import { AccountEditDialog } from "./account-edit-dialog.tsx";
import { AccountsReportDialog } from "./accounts-report-dialog.tsx";
import { PanelToggle } from "./accounts-strip.tsx";
import { BalanceDialog } from "./balance-dialog.tsx";
import { useAccountsPanel } from "./use-accounts-panel.ts";

// The accounts panel (DESIGN.md, Layout): "Balance" on top, then the groups as ZenMoney names
// them. Selecting an account filters the screen through the `accounts` search param; selecting
// it again clears it. A loan, and a person in Debts, open their rows on Transactions over all time. Shown inline on wide screens and in a sheet on narrow ones.

/** The eye toggle's label in each group header. */
const hideLabel: Record<AccountGroup, { hide: () => string; show: () => string }> = {
  accounts: { hide: m.accounts_hide_accounts, show: m.accounts_show_accounts },
  savings: { hide: m.accounts_hide_savings, show: m.accounts_show_savings },
  debts: { hide: m.accounts_hide_debts, show: m.accounts_show_debts },
  loans: { hide: m.accounts_hide_loans, show: m.accounts_show_loans },
};

const groupTitle: Record<AccountGroup, () => string> = {
  accounts: m.accounts_group_accounts,
  savings: m.accounts_group_savings,
  debts: m.accounts_group_debts,
  loans: m.accounts_group_loans,
};

/** The panel reads at a glance: whole units, except where the cents are much of the figure. */
const glance = (value: Money): Money =>
  Math.abs(value.units) >= 100 * SCALE ? { ...value, units: roundUnits(value.units, 0) } : value;

export function AccountsPanel({
  onSelect,
  onCollapse,
}: {
  onSelect?: () => void;
  /** Inline on a wide screen: the panel then has the toggle that collapses it to the strip. */
  onCollapse?: () => void;
}) {
  const layout = usePanelParts();
  const state = useLedger();
  const syncNow = useSyncNow();

  if (state.status === "error") {
    return (
      <Alert variant="destructive" className="mx-3 w-auto">
        <WarningIcon />
        <AlertTitle>{m.region_error_title()}</AlertTitle>
        <AlertDescription>{syncErrorMessage(state.error.code)}</AlertDescription>
        <AlertAction>
          <Button variant="secondary" size="sm" onClick={() => syncNow.mutate()}>
            {m.sync_retry()}
          </Button>
        </AlertAction>
      </Alert>
    );
  }
  if (state.status === "pending") return <PanelSkeleton />;
  return (
    <LayoutMenu title={m.layout_panel()} layout={layout} accounts className="min-h-full">
      <PanelContent ledger={state.ledger} onSelect={onSelect} onCollapse={onCollapse} />
    </LayoutMenu>
  );
}

function PanelSkeleton() {
  return (
    <div className="flex flex-col gap-7 px-5" aria-busy aria-label={m.status_loading()}>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-8 w-40" />
      </div>
      {[0, 1].map((group) => (
        <div key={group} className="flex flex-col gap-1">
          <Skeleton className="mb-2 h-4 w-32" />
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex h-row-compact items-center gap-3">
              <Skeleton className="size-chip-sm rounded-full" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function PanelContent({
  ledger,
  onSelect,
  onCollapse,
}: {
  ledger: Ledger;
  onSelect?: () => void;
  onCollapse?: () => void;
}) {
  const hidden = useSelector(hiddenGroups.atom);
  const touch = useTouchPrimary();
  const collapsed = useSelector(collapsedGroups.atom);
  const shown = useSelector(archivedShown.atom);
  const isShown = useShown("panel");
  const { balance, groups, debts } = useAccountsPanel(ledger);
  const main = ledger.currencyOf(ledger.currency);

  const [reportOpen, setReportOpen] = useState(false);

  const toggleGroup = (group: AccountGroup, open: boolean) =>
    collapsedGroups.set(open ? collapsed.filter((g) => g !== group) : [...collapsed, group]);
  const toggleArchived = (group: AccountGroup, open: boolean) =>
    archivedShown.set(open ? [...shown, group] : shown.filter((g) => g !== group));

  return (
    <div className="flex flex-col gap-6">
      <div className="group/balance relative flex min-h-control-sm flex-col gap-1 px-5">
        {isShown("balance") && (
          <>
            <span className="type-body text-muted-foreground">{m.accounts_balance()}</span>
            <Amount
              value={balance.money}
              currency={main}
              size="headline"
              // dots keep no sign, so no red either
              tone={balance.money.units < 0 && !hidden.includes("accounts") ? "negative" : "plain"}
              // Balance is mostly cards and accounts: hiding them hides it too
              hidden={hidden.includes("accounts")}
              className="w-fit"
            />
          </>
        )}
        <div className="absolute -top-1 right-3 flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  className={cn(
                    "transition-opacity duration-150 motion-reduce:transition-none",
                    !touch && "opacity-0 group-hover/balance:opacity-100 focus-visible:opacity-100",
                  )}
                  variant="quiet"
                  size="icon-sm"
                  aria-label={m.accounts_report_title()}
                  onClick={() => setReportOpen(true)}
                />
              }
            >
              <ChartPieSliceIcon />
            </TooltipTrigger>
            <TooltipContent>{m.accounts_report_title()}</TooltipContent>
          </Tooltip>
          {onCollapse && <PanelToggle expanded onToggle={onCollapse} />}
        </div>
      </div>
      <AccountsReportDialog
        ledger={ledger}
        debts={debts}
        open={reportOpen}
        onOpenChange={setReportOpen}
      />
      {groups
        .filter((group) => isShown(group.group))
        .map((group) => {
          const secret = hidden.includes(group.group);
          return (
            <Collapsible
              key={group.group}
              open={!collapsed.includes(group.group)}
              onOpenChange={(open) => toggleGroup(group.group, open)}
              className="flex flex-col"
            >
              <GroupHeader
                group={group}
                ledger={ledger}
                hidden={secret}
                debts={group.group === "debts" ? debts : null}
              />
              <CollapsibleContent className="flex flex-col px-2">
                {group.group === "debts" ? (
                  <DebtRows ledger={ledger} debts={debts} hidden={secret} onSelect={onSelect} />
                ) : (
                  <>
                    <AccountRows
                      accounts={group.accounts}
                      ledger={ledger}
                      savings={group.group === "savings"}
                      history={group.group === "loans"}
                      hidden={secret}
                      onSelect={onSelect}
                    />
                    {group.archived.length > 0 && (
                      <Collapsible
                        open={shown.includes(group.group)}
                        onOpenChange={(open) => toggleArchived(group.group, open)}
                        className="flex flex-col"
                      >
                        <CollapsibleContent className="flex flex-col">
                          <AccountRows
                            accounts={group.archived}
                            ledger={ledger}
                            savings={group.group === "savings"}
                            history={group.group === "loans"}
                            hidden={secret}
                            archived
                            onSelect={onSelect}
                          />
                        </CollapsibleContent>
                        <ArchivedToggle open={shown.includes(group.group)} />
                      </Collapsible>
                    )}
                  </>
                )}
              </CollapsibleContent>
            </Collapsible>
          );
        })}
    </div>
  );
}

/** Savings and Settings do not filter by an account, so a row there opens its transactions. */
export function useUnfilteredPage(): boolean {
  const matchRoute = useMatchRoute();
  return Boolean(matchRoute({ to: "/savings" }) || matchRoute({ to: "/settings", fuzzy: true }));
}

interface AccountRowProps {
  ledger: Ledger;
  savings: boolean;
  /**
   * A loan: it opens Transactions searched by the account over all time, as a person in Debts
   * opens their rows, instead of filtering the screen. A loan moves a few times a month at most,
   * so one month of any other screen filtered by it is nearly empty.
   */
  history: boolean;
  hidden: boolean;
  archived?: boolean;
  onSelect?: () => void;
}

/** A row per account, a joined one once. */
function AccountRows({
  accounts,
  ...props
}: AccountRowProps & {
  accounts: readonly Account[];
}) {
  return shownAccounts(accounts, props.ledger.joined).map((account) => {
    const whole = props.ledger.joined.get(account.id);
    return whole ? (
      <JoinedAccountRow key={account.id} whole={whole} {...props} />
    ) : (
      <AccountRow key={account.id} account={account} {...props} />
    );
  });
}

/**
 * An account in several currencies: one row with all it holds in the main one, which filters by every currency at
 * once. Its balance is the button that unfolds a row per currency, where each is read, filtered by and corrected.
 */
function JoinedAccountRow({
  whole,
  ...props
}: AccountRowProps & {
  whole: JoinedAccount;
}) {
  const { ledger, savings, hidden, archived = false, onSelect } = props;
  const { main, accounts } = whole;
  const { accounts: selected = [] } = useSearch({ strict: false });
  const unfiltered = useUnfilteredPage();
  const locale = useSelector(localeAtom);
  const touch = useTouchPrimary();
  const [open, setOpen] = useState(false);
  const ids = accounts.map((account) => account.id);
  // folded, the row stands for whichever of its currencies is selected
  const isSelected = open
    ? ids.every((id) => selected.includes(id))
    : ids.some((id) => selected.includes(id));
  const total = joinedBalance(whole, ledger.instruments);
  const currency = ledger.currencyOf(main.instrument);
  const own = otherHolder(main, ledger.users, ledger.user.id) === undefined;
  const amount = (
    <Amount
      value={glance(total.money)}
      currency={currency}
      tone={total.money.units < 0 && !hidden ? "negative" : "muted"}
      hidden={hidden}
    />
  );
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col">
      <div className="group/account relative flex min-w-0">
        <Row
          density="compact"
          dimmed={archived}
          selected={isSelected}
          aria-current={isSelected ? "true" : undefined}
          render={
            unfiltered ? (
              <Link to="/transactions" search={{ accounts: ids }} onClick={onSelect} />
            ) : (
              <Link to="." search={(prev) => selectAccount(prev, ids)} onClick={onSelect} />
            )
          }
        >
          <AccountGlyph account={main} savings={savings} />
          <RowContent>
            <div className="flex min-w-0 items-center gap-1.5">
              <RowTitle>{main.title}</RowTitle>
              {accounts.some(outOfBalance) && <NotInBalanceMark />}
            </div>
            {archived && <RowDescription>{m.accounts_archived()}</RowDescription>}
          </RowContent>
          {/* room for the buttons laid over it: the caret, the amount, and the pencil while it shows */}
          <RowTrailing
            className={cn(
              "invisible",
              touch
                ? "pl-15"
                : "pl-6 group-hover/account:pl-15 group-has-focus-visible/account:pl-15",
            )}
          >
            {amount}
          </RowTrailing>
        </Row>
        <div className="absolute inset-y-0 -right-0.5 flex items-center">
          {own && (
            <AccountEditDialog
              account={main}
              ledger={ledger}
              className={cn(
                "-mr-2 transition-opacity duration-150 motion-reduce:transition-none",
                !touch &&
                  "opacity-0 group-hover/account:opacity-100 group-has-focus-visible/account:opacity-100",
              )}
            />
          )}
          <Tooltip>
            <TooltipTrigger
              render={<CollapsibleTrigger render={<Button variant="ghost" size="sm" />} />}
            >
              <span className="sr-only">{m.account_currencies_show({ account: main.title })}</span>
              <CaretDownIcon className="text-muted-foreground transition-transform duration-150 group-aria-expanded/button:rotate-180 motion-reduce:transition-none" />
              <span className="type-body">{amount}</span>
            </TooltipTrigger>
            <TooltipContent>
              {total.rateDate === null
                ? m.account_currencies_show({ account: main.title })
                : m.accounts_strip_rate({
                    currency: currency.shortTitle,
                    date: formatDate(total.rateDate, locale),
                  })}
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
      <CollapsibleContent className="flex flex-col">
        {accounts.map((account) => (
          <AccountRow key={account.id} account={account} side {...props} />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

function AccountRow({
  account,
  side = false,
  ledger,
  savings,
  history,
  hidden,
  archived = false,
  onSelect,
}: AccountRowProps & {
  account: Account;
  /** One currency of a joined account, under its row: named by the currency, edited with the whole. */
  side?: boolean;
}) {
  const locale = useSelector(localeAtom);
  const { accounts: selected } = useSearch({ strict: false });
  const value = balanceOf(account);
  const isSelected = selected?.includes(account.id) ?? false;
  const unfiltered = useUnfilteredPage();
  const [editing, setEditing] = useState(false);
  const touch = useTouchPrimary();
  // another member's personal account is theirs: the server sends its name and nothing to change
  const holder = otherHolder(account, ledger.users, ledger.user.id);
  const holderName = ledger.users.find((user) => user.id === holder);
  const instrument = ledger.instruments.get(account.instrument);
  const name = side && instrument ? currencyName(instrument, locale) : account.title;
  // hidden dots stay private, and an archived account is closed
  const editableBalance = !hidden && !archived && holder === undefined;
  const amount = (
    <Amount
      value={glance(value)}
      currency={ledger.currencyOf(account.instrument)}
      tone={value.units < 0 && !hidden ? "negative" : "muted"}
      hidden={hidden}
    />
  );
  const row = (
    <Row
      density="compact"
      dimmed={archived}
      selected={isSelected}
      aria-current={isSelected ? "true" : undefined}
      render={
        unfiltered || (history && !isSelected) ? (
          <Link to="/transactions" search={{ accounts: [account.id] }} onClick={onSelect} />
        ) : (
          <Link to="." search={(prev) => selectAccount(prev, [account.id])} onClick={onSelect} />
        )
      }
    >
      {side ? (
        <span className="flex size-chip-sm shrink-0 items-center justify-center type-label text-muted-foreground">
          {ledger.currencyOf(account.instrument).shortTitle}
        </span>
      ) : (
        <AccountGlyph account={account} savings={savings} />
      )}
      <RowContent>
        <div className="flex min-w-0 items-center gap-1.5">
          <RowTitle className={cn(side && "text-muted-foreground first-letter:uppercase")}>
            {name}
          </RowTitle>
          {outOfBalance(account) && <NotInBalanceMark />}
        </div>
        {archived && !side && <RowDescription>{m.accounts_archived()}</RowDescription>}
        {holderName && (
          <RowDescription>{m.account_personal_mark({ name: userName(holderName) })}</RowDescription>
        )}
      </RowContent>
      {/* under the button below it only keeps the amount's room, and the pencil's while it shows */}
      <RowTrailing
        className={cn(
          editableBalance && "invisible",
          !side &&
            (touch ? "pl-9" : "group-hover/account:pl-9 group-has-focus-visible/account:pl-9"),
        )}
      >
        {amount}
      </RowTrailing>
    </Row>
  );
  if (holder !== undefined) return row;
  // The amount is a button of its own, laid over the row: a button cannot sit inside the row's link.
  return (
    <div className="group/account relative flex min-w-0">
      {row}
      <div className="absolute inset-y-0 -right-0.5 flex items-center">
        {!side && (
          <AccountEditDialog
            account={account}
            ledger={ledger}
            className={cn(
              "-mr-2 transition-opacity duration-150 motion-reduce:transition-none",
              !touch &&
                "opacity-0 group-hover/account:opacity-100 group-has-focus-visible/account:opacity-100",
            )}
          />
        )}
        {editableBalance ? (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            <span className="sr-only">{m.balance_update({ account: account.title })}</span>
            <span className="type-body">{amount}</span>
          </Button>
        ) : (
          <span className="invisible px-3.5">{amount}</span>
        )}
      </div>
      {editing && (
        <BalanceDialog account={account} ledger={ledger} onClose={() => setEditing(false)} />
      )}
    </div>
  );
}

/**
 * The quiet mark after the name of an account kept out of Balance but counted in its group's total. Its meaning is
 * in the tooltip on hover and in its label, which becomes part of the row's accessible name; it takes no focus of
 * its own, as the row it sits in is already a link.
 */
export function NotInBalanceMark() {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={m.accounts_not_in_balance()}
            className="flex shrink-0 text-muted-foreground"
          />
        }
      >
        <MinusCircleIcon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{m.accounts_not_in_balance()}</TooltipContent>
    </Tooltip>
  );
}

/** The quiet row under a group's open accounts that shows or folds its archived ones. */
function ArchivedToggle({ open }: { open: boolean }) {
  return (
    <CollapsibleTrigger render={<Row density="compact" render={<button type="button" />} />}>
      {/* in the chip's place, so the label lines up with the account names */}
      <span className="flex size-chip-sm shrink-0 items-center justify-center text-muted-foreground">
        <CaretDownIcon className="transition-transform duration-150 group-aria-expanded/row:rotate-180 motion-reduce:transition-none" />
      </span>
      <RowContent>
        <RowDescription>
          {open ? m.accounts_archived_less() : m.accounts_archived_more()}
        </RowDescription>
      </RowContent>
    </CollapsibleTrigger>
  );
}

/** Hides a group's balances on this device. It shows while the group's header (`group/header`) is hovered. */
function GroupEye({ group, hidden }: { group: AccountGroup; hidden: boolean }) {
  const caps = useShortcutCaps();
  const touch = useTouchPrimary();
  return (
    <span
      className={cn(
        "flex transition-opacity duration-150 motion-reduce:transition-none",
        !hidden &&
          !touch &&
          "opacity-0 group-focus-within/header:opacity-100 group-hover/header:opacity-100",
      )}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <Toggle
              size="icon-xs"
              pressed={hidden}
              onPressedChange={(pressed) => setGroupHidden(group, pressed)}
              aria-label={hideLabel[group].hide()}
            />
          }
        >
          {hidden ? <EyeSlashIcon /> : <EyeIcon />}
        </TooltipTrigger>
        <TooltipContent>
          {hidden ? hideLabel[group].show() : hideLabel[group].hide()}
          <ShortcutKeys keys={caps(hideGroupShortcut[group])} />
        </TooltipContent>
      </Tooltip>
    </span>
  );
}

function GroupHeader({
  group,
  ledger,
  hidden,
  debts,
}: {
  group: PanelGroup;
  ledger: Ledger;
  hidden: boolean;
  debts: Debts | null;
}) {
  const main = ledger.currencyOf(ledger.currency);
  const title = groupTitle[group.group]();

  // The name is the button that folds the group, its caret after it; the eye follows. The total
  // ends on the amounts' edge below it. The name never truncates: where the total does not fit
  // beside it (a narrow sheet, a long name), the total takes a line of its own, still on that edge.
  // The eye shows while the header is hovered or holds focus, always while the group is hidden
  // and always on a touch screen, which has no hover. Hidden it keeps its space, so nothing moves
  // when it appears, and it still takes focus from the keyboard.
  return (
    <div className="group/header flex min-h-11 flex-wrap items-center gap-x-1 px-5">
      <span className="flex items-center gap-1">
        {/* a quiet label over its rows, as the "Balance" label is, not a title */}
        <CollapsibleTrigger render={<Button variant="quiet" size="xs" className="-ml-2.5" />}>
          {title}
          <CaretDownIcon
            data-icon="inline-end"
            className="transition-transform duration-150 group-aria-expanded/button:rotate-180 motion-reduce:transition-none"
          />
        </CollapsibleTrigger>
        <GroupEye group={group.group} hidden={hidden} />
      </span>
      <span className="ml-auto flex h-7 items-center pl-2">
        {debts ? (
          <span className="type-label text-muted-foreground tabular-nums">
            <Amount
              value={glance(debts.owedToMe)}
              currency={main}
              tone="muted"
              size="label"
              hidden={hidden}
            />
            {" / "}
            <Amount
              value={glance(debts.iOwe)}
              currency={main}
              tone="muted"
              size="label"
              hidden={hidden}
            />
          </span>
        ) : (
          <Amount
            value={glance(group.total.money)}
            currency={main}
            size="label"
            // a negative balance is red wherever it shows (DESIGN.md, Amounts)
            tone={group.total.money.units < 0 && !hidden ? "negative" : "muted"}
            hidden={hidden}
          />
        )}
      </span>
    </div>
  );
}

function DebtRows({
  ledger,
  debts,
  hidden,
  onSelect,
}: {
  ledger: Ledger;
  debts: Debts | null;
  hidden: boolean;
  onSelect?: () => void;
}) {
  if (!debts) return null;
  if (debts.owedToMePeople.length === 0 && debts.iOwePeople.length === 0) {
    return <p className="px-3 py-2 type-body text-muted-foreground">{m.accounts_no_debts()}</p>;
  }
  const lists = [
    { heading: m.accounts_debts_owed_to_me(), people: debts.owedToMePeople },
    { heading: m.accounts_debts_i_owe(), people: debts.iOwePeople },
  ].filter((list) => list.people.length > 0);
  return lists.map(({ heading, people }) => (
    <div key={heading} role="group" aria-label={heading} className="flex flex-col">
      {/* a quiet label over its people, as the group header names its group */}
      <span className="px-3 pt-2 pb-1 type-label text-muted-foreground">{heading}</span>
      {people.map((debt) => (
        // a person opens what is behind the number (`debtFilters`)
        <Row
          key={debt.key}
          density="compact"
          render={<Link to="/transactions" search={debtFilters(debt)} onClick={onSelect} />}
        >
          <AccountGlyph type="debt" />
          <RowContent>
            <RowTitle>{debt.name || m.accounts_someone()}</RowTitle>
          </RowContent>
          <RowTrailing>
            <DebtAmount debt={debt} ledger={ledger} hidden={hidden} />
          </RowTrailing>
        </Row>
      ))}
    </div>
  ));
}

/**
 * What a person owes, in the currency it was lent or borrowed in; when that is not the main currency, the amount
 * converted into it and the rate date on hover or focus.
 */
function DebtAmount({ debt, ledger, hidden }: { debt: Debt; ledger: Ledger; hidden: boolean }) {
  const locale = useSelector(localeAtom);
  const main = ledger.currencyOf(ledger.currency);
  if (hidden || debt.native.every((value) => value.instrument === ledger.currency)) {
    return <Amount value={glance(debt.amount)} currency={main} tone="muted" hidden={hidden} />;
  }
  return (
    <Tooltip>
      <TooltipTrigger render={<span tabIndex={0} className="whitespace-nowrap" />}>
        {debt.native.map((value, i) => (
          <Fragment key={value.instrument}>
            {i > 0 && ", "}
            <Amount value={value} currency={ledger.currencyOf(value.instrument)} />
          </Fragment>
        ))}
      </TooltipTrigger>
      <TooltipContent>
        {debt.rateDate === null
          ? m.accounts_strip_in({ currency: main.shortTitle })
          : m.accounts_strip_rate({
              currency: main.shortTitle,
              date: formatDate(debt.rateDate, locale),
            })}{" "}
        <Amount value={debt.amount} currency={main} />
      </TooltipContent>
    </Tooltip>
  );
}
