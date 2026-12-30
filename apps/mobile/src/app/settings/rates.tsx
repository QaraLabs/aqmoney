import { useMemo } from "react";
import { FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openBrowserAsync } from "expo-web-browser";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { currencyName } from "@aqmoney/core/lib/currency-name.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { exchangeQuote } from "@aqmoney/core/lib/money.ts";
import { isoDate } from "@aqmoney/core/lib/month.ts";
import { rateCurrencies } from "@aqmoney/core/settings/rate-currencies.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount } from "#/components/amount.tsx";
import { GroupRow } from "#/components/group.tsx";
import { GUTTER } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { useLocale } from "#/lib/use-locale.ts";

const SOURCE = "https://frankfurter.dev";

/** The rates the balances use, each with its date. */
export default function Rates() {
  useLocale();
  return (
    <StackScreen title={m.settings_rates()}>
      <WithLedger>{({ ledger }) => <RateList ledger={ledger} />}</WithLedger>
    </StackScreen>
  );
}

function RateList({ ledger }: { ledger: Ledger }) {
  const locale = useLocale();
  const insets = useSafeAreaInsets();
  const transactions = useTransactions().data;
  const currencies = useMemo(
    () => rateCurrencies(ledger, transactions ?? []),
    [ledger, transactions],
  );
  const main = ledger.currencyOf(ledger.currency);
  return (
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      data={currencies}
      keyExtractor={(instrument) => String(instrument.id)}
      contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
      ListHeaderComponent={
        <AppText
          size="label"
          tone="muted"
          style={{ paddingHorizontal: GUTTER * 2, paddingVertical: 14 }}
        >
          {m.settings_rates_history()}{" "}
          <Text
            accessibilityRole="link"
            onPress={() => void openBrowserAsync(SOURCE)}
            style={{ textDecorationLine: "underline" }}
          >
            {m.settings_rates_source()}
          </Text>
        </AppText>
      }
      ListEmptyComponent={
        <AppText tone="muted" style={{ paddingHorizontal: GUTTER * 2 }}>
          {m.settings_rates_none({ currency: main.shortTitle })}
        </AppText>
      }
      renderItem={({ item, index }) => {
        const quote = exchangeQuote(item.id, ledger.currency, ledger.instruments);
        return (
          <GroupRow first={index === 0} last={index === currencies.length - 1}>
            <View
              accessible
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 14,
                minHeight: 44,
                paddingHorizontal: GUTTER,
                paddingVertical: 8,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <AppText>
                  <Amount value={quote.quantity} currency={item} /> ={" "}
                  <Amount value={quote.value} currency={main} />
                </AppText>
                <AppText size="label" tone="muted">
                  {currencyName(item, locale)}
                </AppText>
              </View>
              {quote.rateDate !== null && (
                <AppText size="label" tone="muted">
                  {formatShortDate(isoDate(new Date(quote.rateDate * 1000)), locale)}
                </AppText>
              )}
            </View>
          </GroupRow>
        );
      }}
    />
  );
}
