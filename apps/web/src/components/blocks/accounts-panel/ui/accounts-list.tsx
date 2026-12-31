import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { IoAdd, IoChevronDown } from "react-icons/io5";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { LayoutMenu } from "#/components/layout-menu.tsx";
import { usePanelParts, useShown } from "#/components/layout-parts.ts";
import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import {
  archivedShown,
  collapsedGroups,
  hiddenGroups,
} from "@aqmoney/core/lib/device-preferences.ts";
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
import { useNewAccount } from "./account-new-dialog.tsx";
import { DebtAmount, GroupEye, groupTitle } from "./accounts-panel.tsx";
import type { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";

// The accounts as a phone's first screen has them (DESIGN.md, Phones): the everyday ones listed, the
// other groups folded to a name and a total. A row opens the account's page, where its balance and
// its settings are changed, so nothing on the list itself is a small target.

const toggled = (list: ReadonlyArray<string>, group: string) =>
  list.includes(group) ? list.filter((g) => g !== group) : [...list, group];

export function AccountsList({
  ledger,
  panel: { groups, debts },
}: {
  ledger: Ledger;
  panel: ReturnType<typeof useAccountsPanel>;
}) {
  const layout = usePanelParts();
  const isShown = useShown("panel");
  const newAccount = useNewAccount();
  const shown = groups.filter(({ group }) => isShown(group));
  const everyday = shown.find(({ group }) => group === "accounts");
  const rest = shown.filter((group) => group !== everyday);
  return (
    <LayoutMenu title={m.layout_panel()} layout={layout} className="flex flex-col">
      {everyday && (
        <Card>
          <CardHeader>
            <CardTitle>{groupTitle.accounts()}</CardTitle>
          </CardHeader>
          <CardContent>
            <Accounts group={everyday} ledger={ledger} />
          </CardContent>
        </Card>
      )}
      <Card>
        <CardContent className="-my-3 flex flex-col divide-y divide-outline">
          {rest.map((group) => (
            <Group key={group.group} group={group} ledger={ledger} debts={debts} />
          ))}
          <div className="list-bleed">
            <Row
              density="compact"
              className="min-h-15"
              render={<button type="button" onClick={newAccount} />}
            >
              <IoAdd aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <RowContent>
                <RowTitle>{m.account_new()}</RowTitle>
              </RowContent>
            </Row>
          </div>
        </CardContent>
      </Card>
    </LayoutMenu>
  );
}

/** A group folded to its name and total until it is opened; it stays as it was left. */
function Group({
  group,
  ledger,
  debts,
}: {
  group: PanelGroup;
  ledger: Ledger;
  debts: Debts | null;
}) {
  const collapsed = useSelector(collapsedGroups.atom);
  const hidden = useSelector(hiddenGroups.atom).includes(group.group);
  const main = ledger.currencyOf(ledger.currency);
  const open = !collapsed.includes(group.group);
  return (
    <Collapsible
      open={open}
      onOpenChange={() => collapsedGroups.set(toggled(collapsed, group.group))}
    >
      <div className="group/header flex min-h-15 items-center gap-1">
        <CollapsibleTrigger className="group/fold flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className="type-title text-lg font-semibold">{groupTitle[group.group]()}</span>
          <IoChevronDown
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-aria-expanded/fold:rotate-180 motion-reduce:transition-none"
          />
        </CollapsibleTrigger>
        {(open || hidden) && <GroupEye group={group.group} hidden={hidden} size="icon" />}
        {group.group === "debts" && debts ? (
          <span className="flex items-baseline gap-1.5 text-muted-foreground">
            <Amount value={debts.owedToMe} currency={main} size="title" hidden={hidden} />
            /
            <Amount value={debts.iOwe} currency={main} tone="muted" size="title" hidden={hidden} />
          </span>
        ) : (
          <Amount
            value={group.total.money}
            currency={main}
            size="title"
            tone={group.total.money.units < 0 && !hidden ? "negative" : "plain"}
            hidden={hidden}
          />
        )}
      </div>
      <CollapsibleContent className="pb-3">
        {group.group === "debts" ? (
          <People ledger={ledger} debts={debts} hidden={hidden} />
        ) : (
          <Accounts group={group} ledger={ledger} />
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function Accounts({ group, ledger }: { group: PanelGroup; ledger: Ledger }) {
  const archived = useSelector(archivedShown.atom);
  const hidden = useSelector(hiddenGroups.atom).includes(group.group);
  const rows = (accounts: ReadonlyArray<Account>) =>
    shownAccounts(accounts, ledger.joined).map((account) => (
      <AccountLink
        key={account.id}
        account={account}
        ledger={ledger}
        savings={group.group === "savings"}
        hidden={hidden}
      />
    ));
  return (
    <div className="list-bleed flex flex-col">
      {rows(group.accounts)}
      {group.archived.length > 0 && (
        <Collapsible
          open={archived.includes(group.group)}
          onOpenChange={() => archivedShown.set(toggled(archived, group.group))}
        >
          <CollapsibleContent>{rows(group.archived)}</CollapsibleContent>
          <CollapsibleTrigger render={<Row density="compact" render={<button type="button" />} />}>
            <span className="flex size-chip shrink-0 items-center justify-center text-muted-foreground">
              <IoChevronDown className="transition-transform duration-150 group-aria-expanded/row:rotate-180 motion-reduce:transition-none" />
            </span>
            <RowDescription>
              {archived.includes(group.group)
                ? m.accounts_archived_less()
                : m.accounts_archived_more()}
            </RowDescription>
          </CollapsibleTrigger>
        </Collapsible>
      )}
    </div>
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
  const whole = ledger.joined.get(account.id);
  const balance = whole ? joinedBalance(whole, ledger.instruments).money : balanceOf(account);
  const holder = otherHolder(account, ledger.users, ledger.user.id);
  const holderName = ledger.users.find((user) => user.id === holder);
  const note = [
    account.archive && m.accounts_archived(),
    outOfBalance(account) && m.accounts_not_in_balance(),
    holderName && m.account_personal_mark({ name: userName(holderName) }),
  ].filter(Boolean);
  return (
    <AccountMenu account={account} ledger={ledger}>
      <Row
        dimmed={account.archive}
        render={
          <Link
            to="/transactions"
            search={{ accounts: whole ? whole.accounts.map((a) => a.id) : [account.id] }}
          />
        }
      >
        <AccountGlyph account={account} savings={savings} />
        <RowContent>
          <RowTitle>{account.title}</RowTitle>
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
function People({
  ledger,
  debts,
  hidden,
}: {
  ledger: Ledger;
  debts: Debts | null;
  hidden: boolean;
}) {
  if (!debts) {
    return null;
  }
  const people = [...debts.owedToMePeople, ...debts.iOwePeople];
  if (people.length === 0) {
    return <p className="text-muted-foreground">{m.accounts_no_debts()}</p>;
  }
  return (
    <div className="list-bleed flex flex-col">
      {people.map((debt) => (
        <Row
          key={debt.direction + debt.key}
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
    </div>
  );
}
