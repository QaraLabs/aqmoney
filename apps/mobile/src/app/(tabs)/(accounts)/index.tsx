import { FlashList } from "@shopify/flash-list";
import type { FlashListRef } from "@shopify/flash-list";
import { Stack, useRouter } from "expo-router";
import type { NativeStackHeaderItem } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, RefreshControl, useWindowDimensions, View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";
import { formatDay } from "@aqmoney/core/lib/format-date.ts";
import { activeFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount } from "#/components/amount.tsx";
import { FeedHeader } from "#/components/feed-header.tsx";
import { GroupHeading } from "#/components/group.tsx";
import { Logo } from "#/components/logo.tsx";
import { GUTTER } from "#/components/row.tsx";
import { LIST_END, Notices } from "#/components/screen.tsx";
import { SearchField } from "#/components/search-field.tsx";
import { usePullToSync } from "#/components/sync-line.tsx";
import { AppText } from "#/components/text.tsx";
import { TransactionRow } from "#/components/transaction-row.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { useFeed } from "#/lib/data.ts";
import type { ScreenProps } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { changeList, useList, useTapAgain } from "#/lib/view.ts";

const button = (
  label: string,
  name: "gearshape" | "magnifyingglass" | "xmark",
  onPress: () => void,
): NativeStackHeaderItem => ({
  type: "button",
  label,
  icon: { type: "sfSymbol", name },
  onPress,
});

export default function AccountsScreen() {
  const router = useRouter();
  const { q } = useList();
  const { width } = useWindowDimensions();
  const [searching, setSearching] = useState(false);
  useLocale();
  return (
    <>
      <Stack.Screen
        options={{
          title: "",
          // one bar: the search takes the place of what is in it
          headerLeft: () =>
            searching ? (
              <View style={{ width: width - 2 * GUTTER - 52, height: 40 }}>
                <SearchField
                  autoFocus
                  value={q}
                  onChange={(next) => changeList({ q: next })}
                  placeholder={m.tx_search_placeholder()}
                />
              </View>
            ) : (
              <Logo size={26} />
            ),
          unstable_headerRightItems: () =>
            searching
              ? [
                  button(m.close(), "xmark", () => {
                    changeList({ q: "" });
                    setSearching(false);
                  }),
                ]
              : [
                  button(m.tx_search_label(), "magnifyingglass", () => setSearching(true)),
                  button(m.nav_settings(), "gearshape", () => router.push("/settings")),
                ],
        }}
      />
      <WithLedger>{(props) => <Feed {...props} />}</WithLedger>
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
function Feed({ ledger, base }: ScreenProps) {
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
          <DayHeading group={item.group} ledger={ledger} />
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
          <FeedHeader ledger={ledger} base={base} />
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

/** A day over its card: when, and what went out. */
function DayHeading({ group, ledger }: { group: DayGroup; ledger: Ledger }) {
  const locale = useLocale();
  return (
    <View style={{ paddingTop: 20 }}>
      <GroupHeading
        title={formatDay(group.date, locale)}
        end={
          group.expenses.money.units !== 0 && (
            <Amount
              value={group.expenses.money}
              currency={ledger.currencyOf(ledger.currency)}
              size="label"
              tone="muted"
              style={{ maxWidth: "45%" }}
            />
          )
        }
      />
    </View>
  );
}
