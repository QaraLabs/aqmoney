import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import type { Subscription } from "@aqmoney/core/subscriptions/subscriptions.ts";
import {
  markSubscription,
  priceHistory,
  subscriptionDetail,
  useSubscriptions,
} from "@aqmoney/core/subscriptions/use-subscriptions.ts";

import { Amount } from "#/components/amount.tsx";
import { Button } from "#/components/button.tsx";
import { Group } from "#/components/group.tsx";
import { Gone } from "#/components/gone.tsx";
import { GUTTER, PressRow, RowText } from "#/components/row.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import type { ScreenProps } from "#/lib/data.ts";
import { succeeded } from "#/lib/haptics.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** One subscription: what to do with it, and every price it had. */
export default function SubscriptionSheet() {
  return <WithLedger>{(props) => <Open {...props} />}</WithLedger>;
}

function Open(props: ScreenProps) {
  const { key } = useLocalSearchParams<{ key: string }>();
  const found = useSubscriptions(props);
  const item = found?.items.find((each) => each.key === key);
  return !found ? null : item ? <Details item={item} ledger={props.ledger} /> : <Gone />;
}

const PAGE = 12;

function Details({ item, ledger }: { item: Subscription; ledger: ScreenProps["ledger"] }) {
  const router = useRouter();
  const locale = useLocale();
  const today = useToday();
  const insets = useSafeAreaInsets();
  const [limit, setLimit] = useState(PAGE);
  const { status, marker } = item;
  const mark = (next: Parameters<typeof markSubscription>[1]) => () => {
    markSubscription(item, next, today);
    succeeded();
  };
  const history = priceHistory(item);
  return (
    <ScrollView contentContainerStyle={{ gap: 20, paddingBottom: Math.max(insets.bottom, 16) }}>
      <View>
        <SheetHeader title={item.payee} onClose={() => router.back()} />
        <View style={{ alignItems: "center", gap: 2, paddingHorizontal: GUTTER }}>
          <Amount
            value={item.price}
            currency={ledger.currencyOf(item.price.instrument)}
            size="display"
          />
          <AppText size="sub" tone="muted" center>
            {subscriptionDetail(item, locale)}
          </AppText>
          {item.unexpected && (
            <AppText size="sub" tone="caution" center>
              {m.sub_charged_again()}
            </AppText>
          )}
        </View>
      </View>
      <View style={{ gap: 10, paddingHorizontal: GUTTER }}>
        {status === "suggested" && <Button onPress={mark("active")}>{m.sub_confirm()}</Button>}
        {marker ? (
          <Button
            variant="secondary"
            icon="calendar"
            onPress={() => router.push({ pathname: "/plan/[id]", params: { id: marker.reminder } })}
          >
            {m.nav_schedule()}
          </Button>
        ) : (
          status === "active" && (
            <Button
              variant="secondary"
              icon="calendar"
              onPress={() =>
                router.push({
                  pathname: "/plan/[id]",
                  params: {
                    id: "new",
                    copy: item.id,
                    day: item.nextDate < today ? today : item.nextDate,
                    ...(item.yearly && { yearly: "true" }),
                  },
                })
              }
            >
              {m.sub_plan()}
            </Button>
          )
        )}
        {status === "active" && (
          <Button variant="secondary" onPress={mark("cancelled")}>
            {m.sub_mark_cancelled()}
          </Button>
        )}
        {status === "active" || status === "suggested" ? (
          <Button variant="quiet" onPress={mark("ignored")}>
            {m.sub_ignore()}
          </Button>
        ) : (
          <Button variant="secondary" onPress={mark("active")}>
            {m.sub_restore()}
          </Button>
        )}
        {(status === "active" || status === "cancelled") && (
          <AppText size="label" tone="muted" center>
            {status === "cancelled" && !item.unexpected ? m.sub_no_new() : m.sub_cancel_note()}
          </AppText>
        )}
      </View>
      <Group sheet title={m.sub_history()}>
        {history.slice(0, limit).map(({ transaction, price, changed }) => (
          <PressRow
            key={transaction.id}
            onPress={() =>
              router.push({ pathname: "/transaction/[id]", params: { id: transaction.id } })
            }
          >
            <RowText
              title={formatDate(transaction.date, locale)}
              detail={changed ? m.sub_price_change() : undefined}
            />
            <Amount
              value={price}
              currency={ledger.currencyOf(price.instrument)}
              style={{ maxWidth: "50%" }}
            />
          </PressRow>
        ))}
        {history.length > limit && (
          <PressRow onPress={() => setLimit(limit + PAGE)}>
            <AppText tone="muted">{m.plan_link_more()}</AppText>
          </PressRow>
        )}
      </Group>
    </ScrollView>
  );
}
