import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { debtFilters, outOfBalance } from "@aqmoney/core/accounts-panel/panel.ts";
import type { PanelGroup } from "@aqmoney/core/accounts-panel/panel.ts";
import type { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import {
  accountOrder,
  hiddenGroups,
  setGroupHidden,
} from "@aqmoney/core/lib/device-preferences.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import type { Account, AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { inOrder } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { shownAccounts } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { shownBalance } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useAccountSettings } from "#/lib/use-account-settings.ts";
import { showOnly, useList } from "#/lib/view.ts";

import { Amount } from "./amount.tsx";
import { IconButton } from "./button.tsx";
import { AccountGlyph } from "./glyphs.tsx";
import { Group } from "./group.tsx";
import { Icon } from "./icon.tsx";
import { GUTTER, PressRow, RowText } from "./row.tsx";
import { AppText } from "./text.tsx";

export const groupTitle: Record<AccountGroup, () => string> = {
  accounts: m.accounts_group_accounts,
  savings: m.accounts_group_savings,
  debts: m.accounts_group_debts,
  loans: m.accounts_group_loans,
  reserves: m.accounts_group_reserves,
};

const hideLabel: Record<AccountGroup, { hide: () => string; show: () => string }> = {
  accounts: { hide: m.accounts_hide_accounts, show: m.accounts_show_accounts },
  savings: { hide: m.accounts_hide_savings, show: m.accounts_show_savings },
  debts: { hide: m.accounts_hide_debts, show: m.accounts_show_debts },
  loans: { hide: m.accounts_hide_loans, show: m.accounts_show_loans },
  reserves: { hide: m.accounts_hide_reserves, show: m.accounts_show_reserves },
};

type Panel = ReturnType<typeof useAccountsPanel>;

/**
 * On the sheet of accounts, every group in its own card, its total over it: an account, or a person in Debts, opens its
 * transactions, and holding an account its settings.
 */
export function AccountGroups({ panel, ledger }: { panel: Panel; ledger: Ledger }) {
  const hidden = useSelector(hiddenGroups.atom);
  return (
    <View style={{ gap: 24 }}>
      {panel.groups
        // nothing in it: nothing to show, but a hidden one stays, as only it can show its figures again
        .filter(
          ({ group, accounts, archived }) =>
            hidden.includes(group) ||
            (group === "debts"
              ? panel.debts && panel.debts.owedToMePeople.length + panel.debts.iOwePeople.length > 0
              : accounts.length + archived.length > 0),
        )
        .map((group) => (
          <AccountsCard key={group.group} group={group} debts={panel.debts} ledger={ledger} />
        ))}
    </View>
  );
}

export function AccountsCard({
  group,
  debts,
  ledger,
  choice,
}: {
  group: PanelGroup;
  debts: Panel["debts"];
  ledger: Ledger;
  /** On a page that already names the group and its total: a tap picks an account there instead. */
  choice?: { readonly id: string | undefined; readonly onPick: (account: Account) => void };
}) {
  const theme = useTheme();
  const router = useRouter();
  const settings = useAccountSettings(ledger);
  const [archived, setArchived] = useState(false);
  const hidden = useSelector(hiddenGroups.atom).includes(group.group);
  const main = ledger.currencyOf(ledger.currency);
  const show = (filters: Parameters<typeof showOnly>[0]) => {
    showOnly(filters);
    // from the sheet of accounts, back to the list under it
    router.dismissTo("/");
  };
  const { accounts: narrowed = [] } = useList().filters;
  const people = [...(debts?.owedToMePeople ?? []), ...(debts?.iOwePeople ?? [])];
  const order = useSelector(accountOrder.atom);
  const open = inOrder(group.accounts, order);
  const accounts = shownAccounts(archived ? [...open, ...group.archived] : open, ledger.joined);
  const total = (value: Money, tone: "muted" | "negative" = "muted") => (
    <Amount value={value} currency={main} size="label" tone={tone} hidden={hidden} />
  );
  const end = (
    <View style={{ flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
      {group.group === "debts" && debts ? (
        <>
          {total(debts.owedToMe)}
          {debts.iOwe.units !== 0 && (
            <>
              <AppText size="label" tone="faint">
                /
              </AppText>
              {total(debts.iOwe, hidden ? "muted" : "negative")}
            </>
          )}
        </>
      ) : (
        total(group.total.money, group.total.money.units < 0 && !hidden ? "negative" : "muted")
      )}
    </View>
  );
  const eye = (
    <IconButton
      name={hidden ? "eye-off" : "eye"}
      size={16}
      label={hideLabel[group.group][hidden ? "show" : "hide"]()}
      onPress={() => setGroupHidden(group.group, !hidden)}
      hitSlop={8}
      style={{ width: 28, height: 28, marginVertical: -6 }}
    />
  );
  return (
    <Group
      title={choice ? undefined : groupTitle[group.group]()}
      beside={eye}
      end={end}
      sheet={!choice}
      inset={GUTTER + 32 + 14}
    >
      {group.group === "debts"
        ? people.map((debt) => (
            <PressRow
              key={debt.direction + debt.key}
              disabled={choice !== undefined}
              onPress={() => show(debtFilters(debt))}
              style={ROW}
            >
              <AccountGlyph type="debt" />
              <RowText
                title={debt.name || m.accounts_someone()}
                detail={
                  debt.direction === "i-owe"
                    ? m.accounts_debts_i_owe()
                    : m.accounts_debts_owed_to_me()
                }
              />
              <Amount
                value={debt.amount}
                currency={main}
                hidden={hidden}
                style={{ maxWidth: "50%" }}
              />
            </PressRow>
          ))
        : accounts.map((account) => {
            const { ids, balance } = shownBalance(account, ledger);
            const on = choice
              ? choice.id === account.id
              : ids.some((each) => narrowed.includes(each));
            return (
              <PressRow
                key={account.id}
                {...settings(account)}
                accessibilityState={{ selected: on }}
                onPress={() => (choice ? choice.onPick(account) : show({ accounts: ids }))}
                style={[ROW, on && { backgroundColor: theme.selected }]}
              >
                <AccountGlyph account={account} savings={group.group === "savings"} />
                <RowText
                  title={account.title}
                  detail={account.archive ? m.accounts_archived() : null}
                  // why the group's total is not the Balance
                  after={
                    outOfBalance(account) && (
                      <View accessibilityLabel={m.accounts_outside_balance()}>
                        <Icon name="not-counted" size={14} color={theme.muted} />
                      </View>
                    )
                  }
                  dimmed={account.archive}
                />
                <Amount
                  value={balance}
                  currency={ledger.currencyOf(balance.instrument)}
                  tone={balance.units < 0 && !hidden ? "negative" : "text"}
                  hidden={hidden}
                  style={{ maxWidth: "50%" }}
                />
              </PressRow>
            );
          })}
      {group.archived.length > 0 && (
        <PressRow onPress={() => setArchived(!archived)}>
          <AppText tone="muted" style={{ paddingLeft: 46 }}>
            {archived ? m.accounts_archived_less() : m.accounts_archived_more()}
          </AppText>
        </PressRow>
      )}
    </Group>
  );
}

const ROW = { minHeight: 54 } as const;
