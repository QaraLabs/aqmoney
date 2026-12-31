import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";
import { View } from "react-native";

import { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";
import { accountOrder, hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { selectAccount } from "@aqmoney/core/lib/transaction-filters.ts";
import { accountGroup, inOrder } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { shownAccounts } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { shownBalance } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { canSetBalance, useAccountSettings } from "#/lib/use-account-settings.ts";
import { openAccount, setFilters, useList } from "#/lib/view.ts";

import { Circle, Circles } from "./circles.tsx";
import { FilterBar } from "./filter-bar.tsx";
import { AccountGlyph } from "./glyphs.tsx";
import { ScheduleCard } from "./schedule-card.tsx";
import { Headline } from "./summary.tsx";

/** Over the list of transactions: the balance, the accounts to narrow it to, what is planned, and what else narrows it. */
export function FeedHeader({ ledger }: Pick<ScreenProps, "ledger">) {
  const view = useList();
  const searching = view.q.trim() !== "";
  return (
    <View>
      {!searching && (
        <>
          <Balance ledger={ledger} />
          <ScheduleCard ledger={ledger} />
        </>
      )}
      <FilterBar ledger={ledger} searching={searching} />
    </View>
  );
}

function Balance({ ledger }: Pick<ScreenProps, "ledger">) {
  const router = useRouter();
  const { filters } = useList();
  const panel = useAccountsPanel(ledger);
  const settings = useAccountSettings(ledger);
  const hidden = useSelector(hiddenGroups.atom);
  const open = openAccount(filters, ledger);
  const edit = open && settings(open).onLongPress;
  const balance = open ? shownBalance(open, ledger).balance : panel.balance.money;
  // an account opened from elsewhere, as savings from the sheet of accounts, joins the daily ones while it is open
  const daily = shownAccounts(panel.groups[0]?.accounts ?? [], ledger.joined);
  const circles = inOrder(
    open && !daily.some((a) => a.id === open.id) ? [open, ...daily] : daily,
    useSelector(accountOrder.atom),
  );
  const dots = hidden.includes(open ? accountGroup(open) : "accounts");
  return (
    <>
      <View style={{ paddingBottom: 16 }}>
        <Headline
          label={open?.title ?? m.accounts_balance()}
          value={balance}
          ledger={ledger}
          hidden={dots}
          // the balance is of all accounts, so it opens them; an account opens its own settings
          icon={open ? edit && "pencil" : "chevron-down"}
          hint={open ? m.account_edit() : m.accounts_title()}
          onPress={open ? edit : () => router.push("/accounts")}
          // an account's own balance is set by a tap on it; dots stay private
          figure={
            open && !dots && canSetBalance(open, ledger)
              ? {
                  hint: m.balance_update({ account: open.title }),
                  onPress: () =>
                    router.push({ pathname: "/balance/[id]", params: { id: open.id } }),
                }
              : undefined
          }
        />
      </View>
      <Accounts accounts={circles} openId={open?.id} ledger={ledger} />
    </>
  );
}

function Accounts({
  accounts,
  openId,
  ledger,
}: {
  accounts: ReadonlyArray<Account>;
  openId: string | undefined;
  ledger: ScreenProps["ledger"];
}) {
  const settings = useAccountSettings(ledger);
  const { filters } = useList();
  const hidden = useSelector(hiddenGroups.atom);
  const picked = filters.accounts ?? [];
  const order = accounts.map((account) => account.id);
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const swap = (id: string, by: 1 | -1) => {
    const from = order.indexOf(id);
    const next = order.filter((each) => each !== id);
    next.splice(Math.max(0, from + by), 0, id);
    accountOrder.set(next);
  };
  return (
    <Circles
      ids={order}
      at={openId === undefined ? -1 : order.indexOf(openId)}
      onOrder={accountOrder.set}
      onHold={(id) => {
        const account = byId.get(id);
        if (account) {
          settings(account).onLongPress?.();
        }
      }}
    >
      {(id) => {
        const account = byId.get(id);
        if (!account) {
          return null;
        }
        const { ids, balance } = shownBalance(account, ledger);
        const { accessibilityActions = [], onAccessibilityAction } = settings(account);
        return (
          <Circle
            name={account.title}
            value={balance}
            ledger={ledger}
            hidden={hidden.includes(accountGroup(account))}
            on={ids.some((each) => picked.includes(each))}
            narrowed={picked.length > 0}
            onPress={() => setFilters(selectAccount(filters, ids))}
            // VoiceOver cannot drag
            accessibilityActions={[
              ...accessibilityActions,
              { name: "up", label: m.arrange_up({ name: account.title }) },
              { name: "down", label: m.arrange_down({ name: account.title }) },
            ]}
            onAccessibilityAction={({ nativeEvent }) =>
              nativeEvent.actionName === "settings"
                ? onAccessibilityAction?.()
                : swap(id, nativeEvent.actionName === "up" ? -1 : 1)
            }
          >
            <AccountGlyph account={account} size={34} />
          </Circle>
        );
      }}
    </Circles>
  );
}
