import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDayRange } from "@aqmoney/core/lib/format-date.ts";
import { roundUnits } from "@aqmoney/core/lib/money.ts";
import { activeFilters, selectAccount } from "@aqmoney/core/lib/transaction-filters.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { shownAccounts } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { shownBalance } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { changeList, openAccount, setFilters, useList } from "#/lib/view.ts";

import { Amount } from "./amount.tsx";
import { Button } from "./button.tsx";
import { AccountGlyph } from "./glyphs.tsx";
import { Icon } from "./icon.tsx";
import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";

const CIRCLE = 88;
const DISC = 58;

/** Over the list of transactions: the balance, the accounts to narrow it to, and what else narrows it. */
export function FeedHeader({ ledger }: Pick<ScreenProps, "ledger">) {
  const view = useList();
  const searching = view.q.trim() !== "";
  return (
    <View>
      {!searching && <Balance ledger={ledger} />}
      <Narrowed ledger={ledger} searching={searching} />
    </View>
  );
}

function Balance({ ledger }: Pick<ScreenProps, "ledger">) {
  const theme = useTheme();
  const router = useRouter();
  const { filters } = useList();
  const panel = useAccountsPanel(ledger);
  const hidden = useSelector(hiddenGroups.atom);
  const open = openAccount(filters, ledger);
  const balance = open ? shownBalance(open, ledger).balance : panel.balance.money;
  // an account opened from elsewhere, as savings from Net worth, joins the daily ones while it is open
  const daily = shownAccounts(panel.groups[0]?.accounts ?? [], ledger.joined);
  const circles = open && !daily.some((a) => a.id === open.id) ? [open, ...daily] : daily;
  return (
    <>
      <Pressable
        // one account is a part of what net worth is about, so only the whole balance leads there
        disabled={open !== undefined}
        accessibilityRole={open ? undefined : "button"}
        accessibilityHint={open ? undefined : m.nav_networth()}
        onPress={() => router.push("/net-worth")}
        style={({ pressed }) => ({
          alignItems: "center",
          gap: 4,
          paddingHorizontal: GUTTER,
          paddingTop: 12,
          paddingBottom: 16,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <AppText tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
            {open?.title ?? m.accounts_balance()}
          </AppText>
          {!open && <Icon name="chevron-forward" size={12} weight="bold" color={theme.muted} />}
        </View>
        <Amount
          value={balance}
          currency={ledger.currencyOf(balance.instrument)}
          size="display"
          hidden={hidden.includes(open ? accountGroup(open) : "accounts")}
        />
      </Pressable>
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
  const theme = useTheme();
  const router = useRouter();
  const { filters } = useList();
  const hidden = useSelector(hiddenGroups.atom);
  const picked = filters.accounts ?? [];
  const scroll = useRef<ScrollView>(null);
  const index = accounts.findIndex((account) => account.id === openId);
  useEffect(() => {
    if (index >= 0) {
      // "All" stands before the accounts; half a neighbour shows there is more either way
      scroll.current?.scrollTo({ x: Math.max(0, (index + 1) * CIRCLE - CIRCLE * 1.4) });
    }
  }, [index]);
  // the picked account stands out by its fill: the others step back to grey, their logos as they were
  const narrowed = picked.length > 0;
  const lit = theme.dark ? theme.selected : theme.surface;
  const circle = { width: CIRCLE, alignItems: "center", gap: 6, paddingVertical: 6 } as const;
  const disc = {
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: narrowed ? theme.raised : theme.surface,
  } as const;
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      // the first disc starts where the cards do
      contentContainerStyle={{ paddingHorizontal: GUTTER - (CIRCLE - DISC) / 2 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${m.accounts_title()}: ${m.editor_category_more()}`}
        onPress={() => router.push("/accounts")}
        style={({ pressed }) => [circle, { opacity: pressed ? 0.6 : 1 }]}
      >
        <View style={disc}>
          <Icon name="grid" size={20} color={theme.text} />
        </View>
        <AppText size="caption" tone={narrowed ? "muted" : "text"} numberOfLines={1}>
          {m.editor_category_more()}
        </AppText>
      </Pressable>
      {accounts.map((account) => {
        const { ids, balance } = shownBalance(account, ledger);
        const on = ids.some((id) => picked.includes(id));
        return (
          <Pressable
            key={account.id}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => {
              tick();
              setFilters(selectAccount(filters, ids));
            }}
            style={({ pressed }) => [circle, { opacity: pressed ? 0.6 : 1 }]}
          >
            <View style={[disc, on && { backgroundColor: lit }]}>
              <AccountGlyph account={account} size={34} />
            </View>
            <View style={{ alignSelf: "stretch", paddingHorizontal: 4 }}>
              <AppText
                size="caption"
                weight={on ? "semibold" : "regular"}
                tone={narrowed && !on ? "muted" : "text"}
                center
                numberOfLines={1}
              >
                {account.title}
              </AppText>
              <Amount
                value={{ ...balance, units: roundUnits(balance.units, 0) }}
                currency={ledger.currencyOf(balance.instrument)}
                size="caption"
                tone="muted"
                center
                hidden={hidden.includes(accountGroup(account))}
              />
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** The days and the filters the list is narrowed to, each with its way out. */
function Narrowed({ ledger, searching }: { ledger: ScreenProps["ledger"]; searching: boolean }) {
  const locale = useLocale();
  const { filters, days } = useList();
  // the account picked is marked in the row above the list, which a search takes away
  const marked = openAccount(filters, ledger) !== undefined && !searching;
  const count = activeFilters(filters) - (marked ? 1 : 0);
  if (!days && count <= 0) {
    return null;
  }
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
        paddingTop: 16,
        paddingHorizontal: GUTTER,
      }}
    >
      {days && (
        <Button
          small
          variant="secondary"
          icon="close"
          accessibilityLabel={m.tx_show_all_time()}
          onPress={() => changeList({ days: null })}
        >
          {formatDayRange(days.from, days.to, locale)}
        </Button>
      )}
      {count > 0 && (
        <Button
          small
          variant="secondary"
          icon="close"
          onPress={() => changeList({ filters: marked ? { accounts: filters.accounts } : {} })}
        >
          {m.tx_filters_reset()}
        </Button>
      )}
    </View>
  );
}
