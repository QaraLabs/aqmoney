import { useSelector } from "@tanstack/react-store";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";

import { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";
import { useTrajectory } from "@aqmoney/core/budget/use-trajectory.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDayRange, formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { roundUnits } from "@aqmoney/core/lib/money.ts";
import { activeFilters, selectAccount } from "@aqmoney/core/lib/transaction-filters.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { shownAccounts } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { shownBalance, useAgenda } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { changeList, openAccount, setFilters, useList, useMonth } from "#/lib/view.ts";

import { Amount, useMoneyText } from "./amount.tsx";
import { Button } from "./button.tsx";
import { AccountGlyph } from "./glyphs.tsx";
import { Group } from "./group.tsx";
import { Icon, Mark } from "./icon.tsx";
import { Chevron, GUTTER, PressRow, RowText } from "./row.tsx";
import { AppText } from "./text.tsx";

const CIRCLE = 88;

/** Over the list of transactions: the balance, the accounts to narrow it to, and what is coming up. */
export function FeedHeader({ ledger, base }: ScreenProps) {
  const view = useList();
  const searching = view.q.trim() !== "";
  return (
    <View>
      {!searching && <Balance ledger={ledger} />}
      {!searching && <Ahead ledger={ledger} base={base} />}
      <ListTitle ledger={ledger} searching={searching} />
    </View>
  );
}

function Balance({ ledger }: Pick<ScreenProps, "ledger">) {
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
      <View
        style={{
          alignItems: "center",
          gap: 4,
          paddingHorizontal: GUTTER,
          paddingTop: 12,
          paddingBottom: 16,
        }}
      >
        <AppText tone="muted" numberOfLines={1}>
          {open?.title ?? m.accounts_balance()}
        </AppText>
        <Amount
          value={balance}
          currency={ledger.currencyOf(balance.instrument)}
          size="display"
          hidden={hidden.includes(open ? accountGroup(open) : "accounts")}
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
  const circle = { width: CIRCLE, alignItems: "center", gap: 6, paddingVertical: 6 } as const;
  const disc = {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.surface,
  } as const;
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: 4 }}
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
        <AppText size="caption" numberOfLines={1}>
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
            style={({ pressed }) => [
              circle,
              { opacity: picked.length > 0 && !on ? 0.45 : pressed ? 0.6 : 1 },
            ]}
          >
            <View style={[disc, on && { borderWidth: 2, borderColor: theme.text }]}>
              <AccountGlyph account={account} size={34} />
            </View>
            <View style={{ alignSelf: "stretch", paddingHorizontal: 4 }}>
              <AppText size="caption" center numberOfLines={1}>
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

/** What the money at hand has to last for: a day's share of it, and the plans ahead. */
function Ahead({ ledger, base }: ScreenProps) {
  const theme = useTheme();
  const router = useRouter();
  const locale = useLocale();
  const { filters } = useList();
  const text = useMoneyText(ledger);
  const { now, show } = useMonth(ledger);
  const { series } = useTrajectory({ ledger, base, month: now });
  const agenda = useAgenda(ledger, filters);
  const perDay = openAccount(filters, ledger) ? undefined : series?.figures.perDay;
  const soon = agenda?.days.flatMap((day) => day.transactions) ?? [];
  const missed = agenda?.missed.length ?? 0;
  const [next] = soon;
  // what was missed comes before what is next
  const missedNote = missed > 0 && `${m.plan_missed_title()} · ${missed}`;
  return (
    <Group inset={GUTTER + 28 + 14} style={{ marginTop: 12 }}>
      {perDay && (
        <PressRow
          onPress={() => {
            show(now);
            router.navigate("/budget");
          }}
        >
          <Mark name="speedometer" color={theme.income} />
          <Titled title={m.plan_safe()}>{m.plan_safe_per_day({ amount: text(perDay) })}</Titled>
          <Chevron />
        </PressRow>
      )}
      {(next || missed > 0) && (
        <PressRow onPress={() => router.push("/schedule")}>
          <Mark name="calendar" color={theme.negative} />
          <Titled title={m.overview_coming_up()} tone={missedNote ? "caution" : "muted"}>
            {missedNote || (next ? `${soon.length} · ${formatShortDate(next.date, locale)}` : "")}
          </Titled>
          <Chevron />
        </PressRow>
      )}
    </Group>
  );
}

/** A row's name and what it comes to, on one line; one under the other with large text, as in Settings. */
function Titled({
  title,
  tone = "muted",
  children,
}: {
  title: string;
  tone?: "muted" | "caution";
  children: string;
}) {
  const stacked = useWindowDimensions().fontScale > 1.25;
  const value = (
    <AppText tone={tone} fit style={{ flexShrink: 1 }}>
      {children}
    </AppText>
  );
  return stacked ? (
    <RowText title={title} below={value} />
  ) : (
    <>
      <RowText title={title} />
      {value}
    </>
  );
}

function ListTitle({ ledger, searching }: { ledger: ScreenProps["ledger"]; searching: boolean }) {
  const locale = useLocale();
  const { filters, days } = useList();
  // the account picked is marked in the row above the list, which a search takes away
  const marked = openAccount(filters, ledger) !== undefined && !searching;
  const count = activeFilters(filters) - (marked ? 1 : 0);
  return (
    <View style={{ paddingTop: 28, gap: 10, paddingHorizontal: GUTTER }}>
      <AppText
        size="screen"
        accessibilityRole="header"
        numberOfLines={1}
        style={{ paddingHorizontal: GUTTER, marginBottom: -8 }}
      >
        {m.nav_transactions()}
      </AppText>
      {(days || count > 0) && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 8 }}>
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
      )}
    </View>
  );
}
