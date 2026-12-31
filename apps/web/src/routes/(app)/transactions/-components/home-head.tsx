import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";
import { IoCalendar, IoChevronDown, IoPencil } from "react-icons/io5";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import {
  AccountEditDialog,
  AccountMenu,
  BalanceDialog,
  useAccountsPanel,
} from "#/components/blocks/accounts-panel/index.ts";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Button } from "#/components/ui/button.tsx";
import { useOverlay } from "#/lib/navigation.ts";
import { balanceOf, joinedBalance } from "@aqmoney/core/accounts-panel/panel.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import {
  accountOrder,
  currencyFormat,
  hiddenGroups,
} from "@aqmoney/core/lib/device-preferences.ts";
import { capitalize } from "@aqmoney/core/lib/format-date.ts";
import { dateFormat } from "@aqmoney/core/lib/intl.ts";
import { shownAmount } from "@aqmoney/core/lib/ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { dateOf } from "@aqmoney/core/lib/month.ts";
import { selectAccount } from "@aqmoney/core/lib/transaction-filters.ts";
import { agendaOf, dayAway } from "@aqmoney/core/schedule/agenda.ts";
import { accountGroup, inOrder, otherHolder } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { shownAccounts, sidesOf } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { useReminderMarkers } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { transactionParts } from "@aqmoney/core/transaction-row/parts.ts";

// What a phone's Home opens with, over the list of transactions (DESIGN.md, Phones): the balance, the
// everyday accounts as circles to narrow the list to, and what is planned next. With one account open
// the same place has its name, what it holds and its settings.

export function HomeHead({ account, ledger }: { account: Account | undefined; ledger: Ledger }) {
  const panel = useAccountsPanel(ledger);
  const daily = shownAccounts(panel.groups[0]?.accounts ?? [], ledger.joined);
  // one opened from elsewhere, as savings from the sheet of accounts, joins them while it is open
  const circles = inOrder(
    account && !daily.some((a) => a.id === account.id) ? [account, ...daily] : daily,
    useSelector(accountOrder.atom),
  );
  return (
    <div className="flex flex-col gap-4 pt-3">
      {account ? (
        <AccountHeadline account={account} ledger={ledger} />
      ) : (
        <Balance balance={panel.balance.money} ledger={ledger} />
      )}
      <nav
        aria-label={m.accounts_title()}
        data-hscroll=""
        className="-mx-[calc(var(--page-gutter)-var(--spacing)*1)] flex overflow-x-auto px-2 [scrollbar-width:none] before:m-auto after:m-auto [&::-webkit-scrollbar]:hidden"
      >
        {circles.map((each) => (
          <Circle key={each.id} account={each} open={account} ledger={ledger} />
        ))}
      </nav>
      <NextPlanned ledger={ledger} />
    </div>
  );
}

function Figure({ value, ledger, hidden }: { value: Money; ledger: Ledger; hidden: boolean }) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const currency = ledger.currencyOf(value.instrument);
  // read by `type-hero`
  const style: React.CSSProperties & Record<"--chars", number> = {
    "--chars": formatMoney(value, currency, locale, { format }).length,
  };
  return (
    <span style={style}>
      <Amount value={value} currency={currency} size="hero" hidden={hidden} />
    </span>
  );
}

const headline = "flex max-w-full flex-col items-center gap-0.5 self-center text-center";

function Balance({ balance, ledger }: { balance: Money; ledger: Ledger }) {
  const [, setOpen] = useOverlay("accounts");
  const hidden = useSelector(hiddenGroups.atom).includes("accounts");
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={`${headline} rounded-2xl active:opacity-60`}
      onClick={() => setOpen(true)}
    >
      <span className="flex items-center gap-1.5 type-title">
        {m.accounts_balance()}
        <IoChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
      </span>
      <Figure value={balance} ledger={ledger} hidden={hidden} />
    </button>
  );
}

/** A tap on the name opens the account's settings, one on what it holds sets it. */
function AccountHeadline({ account, ledger }: { account: Account; ledger: Ledger }) {
  const [setting, setSetting] = useState<Account>();
  const hidden = useSelector(hiddenGroups.atom).includes(accountGroup(account));
  const sides = sidesOf(account, ledger.joined);
  const whole = ledger.joined.get(account.id);
  const mine = otherHolder(account, ledger.users, ledger.user.id) === undefined;
  // as in the panel: dots stay private, a closed account is closed, another member's is theirs
  const settable = mine && !hidden && !account.archive;
  const total = whole ? joinedBalance(whole, ledger.instruments).money : balanceOf(account);
  const figure = <Figure value={total} ledger={ledger} hidden={hidden} />;
  return (
    <div className={headline}>
      {mine ? (
        <AccountEditDialog
          account={account}
          ledger={ledger}
          trigger={
            <button
              type="button"
              className="flex min-h-8 max-w-full items-center gap-1.5 rounded-lg px-2 type-title active:opacity-60"
            >
              <span className="truncate">{account.title}</span>
              <IoPencil aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            </button>
          }
        />
      ) : (
        <span className="max-w-full truncate type-title">{account.title}</span>
      )}
      {settable && sides.length === 1 ? (
        <button
          type="button"
          className="rounded-2xl active:opacity-60"
          onClick={() => setSetting(account)}
        >
          <span className="sr-only">{m.balance_update({ account: account.title })}</span>
          {figure}
        </button>
      ) : (
        figure
      )}
      {sides.length > 1 && (
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          {sides.map((side) => (
            <Button
              key={side.id}
              variant="secondary"
              size="sm"
              disabled={!settable}
              onClick={() => setSetting(side)}
            >
              <span className="sr-only">{m.balance_update({ account: side.title })}</span>
              <Amount
                value={balanceOf(side)}
                currency={ledger.currencyOf(side.instrument)}
                hidden={hidden}
              />
            </Button>
          ))}
        </div>
      )}
      {setting && (
        <BalanceDialog account={setting} ledger={ledger} onClose={() => setSetting(undefined)} />
      )}
    </div>
  );
}

/** An account to show alone; pressed again, all of them are back. */
function Circle({
  account,
  open,
  ledger,
}: {
  account: Account;
  open: Account | undefined;
  ledger: Ledger;
}) {
  const hidden = useSelector(hiddenGroups.atom).includes(accountGroup(account));
  const whole = ledger.joined.get(account.id);
  const balance = whole ? joinedBalance(whole, ledger.instruments).money : balanceOf(account);
  const ids = sidesOf(account, ledger.joined).map((side) => side.id);
  const on = open?.id === account.id;
  return (
    <AccountMenu account={account} ledger={ledger}>
      <Link
        to="/transactions"
        search={(prev) => selectAccount(prev, ids)}
        replace={open !== undefined && !on}
        aria-current={on ? "true" : undefined}
        // the row is a way around the page, not a picture to drag
        draggable={false}
        className="group/circle flex w-19 shrink-0 flex-col items-center gap-1.5 rounded-2xl py-1 text-center data-dimmed:text-muted-foreground active:opacity-60"
        data-dimmed={(open && !on) || undefined}
      >
        <span className="flex size-14.5 items-center justify-center rounded-full bg-secondary group-aria-[current]/circle:bg-foreground/15">
          <AccountGlyph account={account} />
        </span>
        <span className="flex w-full flex-col px-1 text-[0.6875rem] leading-3.5">
          <span className="truncate group-aria-[current]/circle:font-semibold">
            {account.title}
          </span>
          <Amount
            value={balance}
            currency={ledger.currencyOf(balance.instrument)}
            tone="muted"
            size="inherit"
            hidden={hidden}
            whole
            className="truncate"
          />
        </span>
      </Link>
    </AccountMenu>
  );
}

/** A day as a page of a calendar, which tells a plan from the transactions under it. */
function DayPage({ date }: { date: string }) {
  const locale = useSelector(localeAtom);
  const day = dateOf(date);
  return (
    <span className="flex h-10.5 w-chip shrink-0 flex-col items-center justify-center rounded-lg bg-secondary leading-none">
      <span className="text-[0.6875rem] text-muted-foreground">
        {dateFormat(locale, { month: "short" }).format(day).replace(".", "")}
      </span>
      <span className="pt-0.5 text-base font-semibold tabular-nums">{day.getDate()}</span>
    </span>
  );
}

/**
 * The way to the schedule: what is planned next, when and how much, and how many were missed. Nothing planned, nothing
 * to show.
 */
function NextPlanned({ ledger }: { ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const today = useToday();
  const markers = useReminderMarkers().data;
  // all of it, whatever the list under it is narrowed to
  const agenda = useMemo(
    () =>
      markers &&
      agendaOf(markers, {
        today,
        context: {
          currency: ledger.currency,
          rates: ledger.instruments,
          accountsById: ledger.accountsById,
        },
        matches: () => true,
      }),
    [markers, today, ledger],
  );
  if (!agenda || agenda.markers.size === 0) {
    return null;
  }
  const missed = agenda.missed.length > 0 && m.plan_missed_count({ count: agenda.missed.length });
  const next = agenda.days[0]?.transactions[0];
  const parts = next && transactionParts(next, ledger);
  const amount = next && parts && shownAmount(next, parts.movement);
  const away = next && dayAway(next.date, today, locale);
  return (
    <div className="rounded-2xl border border-outline">
      <Row render={<Link to="/schedule" />} aria-description={m.nav_schedule()}>
        {next && parts && amount ? (
          <>
            <DayPage date={next.date} />
            <RowContent>
              <RowTitle>
                {parts.movement === "expense" || parts.movement === "income"
                  ? parts.label
                  : (parts.payee ?? parts.account)}
              </RowTitle>
              <RowDescription>
                {[away ? capitalize(away, locale) : parts.account, missed]
                  .filter(Boolean)
                  .join(" · ")}
              </RowDescription>
            </RowContent>
            <RowTrailing>
              <Amount
                value={amount}
                currency={ledger.currencyOf(amount.instrument)}
                tone={parts.movement === "income" ? "income" : "plain"}
              />
            </RowTrailing>
          </>
        ) : (
          <>
            <IconChip>
              <IoCalendar />
            </IconChip>
            <RowContent>
              <RowTitle>{m.nav_schedule()}</RowTitle>
              {missed && <RowDescription>{missed}</RowDescription>}
            </RowContent>
          </>
        )}
      </Row>
    </div>
  );
}
