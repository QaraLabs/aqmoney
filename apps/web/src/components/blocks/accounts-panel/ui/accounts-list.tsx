import { Link, useSearch } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { IoWallet } from "react-icons/io5";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { LayoutMenu } from "#/components/layout-menu.tsx";
import { usePanelParts, useShown } from "#/components/layout-parts.ts";
import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { CardLines } from "#/components/ui/card.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { archivedShown, hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { otherHolder } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { shownAccounts } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { userName } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import {
  balanceOf,
  debtFilters,
  joinedBalance,
  outOfBalance,
} from "@aqmoney/core/accounts-panel/panel.ts";
import type { Debts, PanelGroup } from "@aqmoney/core/accounts-panel/panel.ts";
import { AccountMenu } from "./account-menu.tsx";
import { DebtAmount, GroupEye, groupTitle, NotInBalanceMark } from "./accounts-panel.tsx";
import type { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";

// The accounts as a phone's sheet of them has them (DESIGN.md, Phones), which is the iPhone app's: the whole balance,
// then a card for each group with its total over it. A row opens the account's page, where its balance and
// its settings are changed, so nothing on the list itself is a small target.

/** A line of a card: to its edges, and its hairline from where the text starts. */
const line = "min-h-13.5 rounded-none px-4";
const lines = "[--line-from:--spacing(18)]";

const toggled = (list: ReadonlyArray<string>, group: string) =>
  list.includes(group) ? list.filter((g) => g !== group) : [...list, group];

export function AccountsList({
  ledger,
  panel: { balance, groups, debts },
}: {
  ledger: Ledger;
  panel: ReturnType<typeof useAccountsPanel>;
}) {
  const layout = usePanelParts();
  const isShown = useShown("panel");
  const hidden = useSelector(hiddenGroups.atom);
  const { accounts } = useSearch({ strict: false });
  const people = (debts?.owedToMePeople.length ?? 0) + (debts?.iOwePeople.length ?? 0);
  return (
    <LayoutMenu title={m.layout_panel()} layout={layout} className="flex flex-col gap-6">
      {/* from one account back to all of them */}
      <CardLines>
        <Row
          className={line}
          selected={!accounts?.length}
          render={<Link to="/transactions" search={{}} />}
        >
          <IconChip tone="quiet">
            <IoWallet />
          </IconChip>
          <RowContent>
            <RowTitle>{m.accounts_balance()}</RowTitle>
          </RowContent>
          <RowTrailing>
            <Amount
              value={balance.money}
              currency={ledger.currencyOf(balance.money.instrument)}
              className="font-semibold"
              hidden={hidden.includes("accounts")}
            />
          </RowTrailing>
        </Row>
      </CardLines>
      {groups
        // nothing in it: nothing to show, but a hidden one stays, as only it can show its figures again
        .filter(
          ({ group, accounts: open, archived }) =>
            isShown(group) &&
            (hidden.includes(group) ||
              (group === "debts" ? people > 0 : open.length + archived.length > 0)),
        )
        .map((group) => (
          <Group key={group.group} group={group} ledger={ledger} debts={debts} />
        ))}
    </LayoutMenu>
  );
}

function Group({
  group,
  ledger,
  debts,
}: {
  group: PanelGroup;
  ledger: Ledger;
  debts: Debts | null;
}) {
  const hidden = useSelector(hiddenGroups.atom).includes(group.group);
  const main = ledger.currencyOf(ledger.currency);
  return (
    <section className="flex flex-col gap-1">
      <div className="group/header flex min-h-7 items-center gap-1 px-4 type-label font-normal text-muted-foreground">
        <h3>{groupTitle[group.group]()}</h3>
        <GroupEye group={group.group} hidden={hidden} />
        <span className="ml-auto flex items-baseline gap-1.5">
          {group.group === "debts" && debts ? (
            <>
              <Amount
                value={debts.owedToMe}
                currency={main}
                tone="muted"
                size="inherit"
                hidden={hidden}
              />
              /
              <Amount
                value={debts.iOwe}
                currency={main}
                tone="muted"
                size="inherit"
                hidden={hidden}
              />
            </>
          ) : (
            <Amount
              value={group.total.money}
              currency={main}
              tone={group.total.money.units < 0 && !hidden ? "negative" : "muted"}
              size="inherit"
              hidden={hidden}
            />
          )}
        </span>
      </div>
      {group.group === "debts" ? (
        <PeopleLines ledger={ledger} debts={debts} hidden={hidden} />
      ) : (
        <AccountLines group={group} ledger={ledger} hidden={hidden} />
      )}
    </section>
  );
}

/** The accounts of one group, a line each. */
export function AccountLines({
  group,
  ledger,
  hidden,
}: {
  group: PanelGroup;
  ledger: Ledger;
  hidden: boolean;
}) {
  const shown = useSelector(archivedShown.atom);
  const archived = shown.includes(group.group);
  return (
    <CardLines className={lines}>
      {shownAccounts(
        archived ? [...group.accounts, ...group.archived] : group.accounts,
        ledger.joined,
      ).map((account) => (
        <AccountLink
          key={account.id}
          account={account}
          ledger={ledger}
          savings={group.group === "savings"}
          hidden={hidden}
        />
      ))}
      {group.archived.length > 0 && (
        <Row
          className={cn(line, "min-h-11 pl-18 text-muted-foreground")}
          render={<button type="button" aria-expanded={archived} />}
          onClick={() => archivedShown.set(toggled(shown, group.group))}
        >
          {archived ? m.accounts_archived_less() : m.accounts_archived_more()}
        </Row>
      )}
    </CardLines>
  );
}

/** One account, or one that holds several currencies, which stands for all of them. */
function AccountLink({
  account,
  ledger,
  savings,
  hidden,
}: {
  account: Account;
  ledger: Ledger;
  savings: boolean;
  hidden: boolean;
}) {
  const { accounts } = useSearch({ strict: false });
  const whole = ledger.joined.get(account.id);
  const ids = whole ? whole.accounts.map((a) => a.id) : [account.id];
  const balance = whole ? joinedBalance(whole, ledger.instruments).money : balanceOf(account);
  const holder = otherHolder(account, ledger.users, ledger.user.id);
  const holderName = ledger.users.find((user) => user.id === holder);
  const note = [
    account.archive && m.accounts_archived(),
    holderName && m.account_personal_mark({ name: userName(holderName) }),
  ].filter(Boolean);
  return (
    <AccountMenu account={account} ledger={ledger}>
      <Row
        className={line}
        dimmed={account.archive}
        selected={ids.some((id) => accounts?.includes(id))}
        render={<Link to="/transactions" search={{ accounts: ids }} />}
      >
        <AccountGlyph account={account} savings={savings} />
        <RowContent>
          <div className="flex min-w-0 items-center gap-1.5">
            <RowTitle>{account.title}</RowTitle>
            {outOfBalance(account) && <NotInBalanceMark />}
          </div>
          {note.length > 0 && (
            <RowDescription className="whitespace-normal">{note.join(" · ")}</RowDescription>
          )}
        </RowContent>
        <RowTrailing>
          <Amount
            value={balance}
            currency={ledger.currencyOf(balance.instrument)}
            tone={balance.units < 0 && !hidden ? "negative" : "plain"}
            hidden={hidden}
          />
        </RowTrailing>
      </Row>
    </AccountMenu>
  );
}

/** Who owes, and whom the reader owes: a person opens what is behind the number. */
export function PeopleLines({
  ledger,
  debts,
  hidden,
}: {
  ledger: Ledger;
  debts: Debts | null;
  hidden: boolean;
}) {
  const people = [...(debts?.owedToMePeople ?? []), ...(debts?.iOwePeople ?? [])];
  return (
    <CardLines className={lines}>
      {people.map((debt) => (
        <Row
          key={debt.direction + debt.key}
          className={line}
          render={<Link to="/transactions" search={debtFilters(debt)} />}
        >
          <AccountGlyph type="debt" />
          <RowContent>
            <RowTitle>{debt.name || m.accounts_someone()}</RowTitle>
            <RowDescription>
              {debt.direction === "i-owe"
                ? m.accounts_debts_i_owe()
                : m.accounts_debts_owed_to_me()}
            </RowDescription>
          </RowContent>
          <RowTrailing className={cn(debt.direction === "i-owe" && "text-muted-foreground")}>
            <DebtAmount debt={debt} ledger={ledger} hidden={hidden} />
          </RowTrailing>
        </Row>
      ))}
    </CardLines>
  );
}
