import { FlashList } from "@shopify/flash-list";
import type { FlashListRef } from "@shopify/flash-list";
import { Stack } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, RefreshControl, useWindowDimensions, View } from "react-native";

import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";
import { formatDay } from "@aqmoney/core/lib/format-date.ts";
import { activeFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { FeedHeader } from "#/components/feed-header.tsx";
import { Logo } from "#/components/logo.tsx";
import { GUTTER } from "#/components/row.tsx";
import { barButton, BarFade, LIST_END, Notices, tabActions } from "#/components/screen.tsx";
import { SearchField } from "#/components/search-field.tsx";
import { usePullToSync } from "#/components/sync-line.tsx";
import { AppText } from "#/components/text.tsx";
import { TransactionRow } from "#/components/transaction-row.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { useFeed } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { GLASS, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { changeList, setFilters, useList, useTapAgain } from "#/lib/view.ts";

/** What the bar keeps for its margins and the button. A wider field does not fit, and iOS folds it all into a menu. */
const SEARCH_BESIDE = 104;

/** Reads the text itself: through the bar's options it comes back late, and what was typed meanwhile is lost. */
function BarSearch() {
  const { q } = useList();
  const { width } = useWindowDimensions();
  return (
    <View style={{ width: width - SEARCH_BESIDE, height: 36 }}>
      <SearchField
        autoFocus
        bare={GLASS}
        value={q}
        onChange={(next) => changeList({ q: next })}
        placeholder={m.tx_search_placeholder()}
      />
    </View>
  );
}

export default function AccountsScreen() {
  const [searching, setSearching] = useState(false);
  const inAccount = Boolean(useList().filters.accounts?.length) && !searching;
  useLocale();
  return (
    <>
      <Stack.Screen
        options={{
          // one bar: the search takes the place of what is in it
          headerLeft: () => (searching ? <BarSearch /> : <Logo size={26} />),
          // an account opens on this same screen, so the way back to all of them stands where one always does
          unstable_headerLeftItems: inAccount
            ? () => [
                barButton(m.nav_back(), "chevron.backward", () =>
                  setFilters({ accounts: undefined }),
                ),
              ]
            : undefined,
          unstable_headerRightItems: () =>
            searching
              ? [
                  barButton(m.close(), "xmark", () => {
                    changeList({ q: "" });
                    setSearching(false);
                  }),
                ]
              : tabActions(
                  barButton(m.tx_search_label(), "magnifyingglass", () => setSearching(true)),
                ),
        }}
      />
      <WithLedger>{(props) => <Feed {...props} />}</WithLedger>
      <BarFade />
    </>
  );
}

type Item =
  | { readonly type: "day"; readonly key: string; readonly group: DayGroup }
  | {
      readonly type: "row";
      readonly key: string;
      readonly transaction: Transaction;
      readonly first: boolean;
      readonly last: boolean;
    };

/** The balance, the accounts and every transaction, the latest first. */
function Feed({ ledger }: ScreenProps) {
  const theme = useTheme();
  const view = useList();
  // typing stays quick while years of rows are searched
  const groups = useFeed(ledger, useDeferredValue(view));
  const { refreshing, refresh } = usePullToSync();
  const list = useRef<FlashListRef<Item>>(null);
  const items = useMemo(
    () =>
      (groups ?? []).flatMap((group): Array<Item> => [
        { type: "day", key: group.date, group },
        ...group.transactions.map((transaction, index, all): Item => ({
          type: "row",
          key: transaction.id,
          transaction,
          first: index === 0,
          last: index === all.length - 1,
        })),
      ]),
    [groups],
  );

  // another search or filter is another list, so its first row comes back under the bar
  const bar = useHeaderHeight();
  const narrowed = JSON.stringify(view);
  useEffect(() => {
    if (list.current && list.current.getAbsoluteLastScrollOffset() > 0) {
      list.current.scrollToOffset({ offset: -bar, animated: false });
    }
  }, [narrowed, bar]);
  useTapAgain(() => list.current?.scrollToOffset({ offset: -bar, animated: true }));

  return (
    <FlashList
      ref={list}
      data={items}
      keyExtractor={(item) => item.key}
      getItemType={(item) => item.type}
      contentInsetAdjustmentBehavior="automatic"
      scrollToOverflowEnabled
      maintainVisibleContentPosition={{ disabled: true }}
      renderItem={({ item }) =>
        item.type === "day" ? (
          <DayHeading date={item.group.date} />
        ) : (
          <TransactionRow
            transaction={item.transaction}
            ledger={ledger}
            first={item.first}
            last={item.last}
          />
        )
      }
      ListHeaderComponent={
        <>
          <Notices />
          <FeedHeader ledger={ledger} />
        </>
      }
      ListEmptyComponent={
        groups && (
          <AppText tone="muted" center style={{ paddingVertical: 56, paddingHorizontal: 32 }}>
            {view.q || view.days || activeFilters(view.filters) > 0
              ? m.tx_filter_none_found()
              : m.tx_empty_all_title()}
          </AppText>
        )
      }
      ListFooterComponent={<View style={{ height: LIST_END }} />}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onScrollBeginDrag={Keyboard.dismiss}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.muted} />
      }
    />
  );
}

/** The day over its card. The days are the list's only headings, so they read as such. */
function DayHeading({ date }: { date: string }) {
  const locale = useLocale();
  return (
    <AppText
      size="title"
      accessibilityRole="header"
      numberOfLines={1}
      style={{ paddingTop: 28, paddingBottom: 10, paddingHorizontal: GUTTER * 2 }}
    >
      {formatDay(date, locale)}
    </AppText>
  );
}
