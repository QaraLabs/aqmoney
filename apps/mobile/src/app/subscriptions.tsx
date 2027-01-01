import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import {
  addSubscriptions,
  subscriptionDetail,
  useSubscriptions,
} from "@aqmoney/core/subscriptions/use-subscriptions.ts";

import { Amount, useMoneyText, whole } from "#/components/amount.tsx";
import { Group } from "#/components/group.tsx";
import { PurchasePicker } from "#/components/purchase-picker.tsx";
import { Chevron, GUTTER, PressRow, RowText } from "#/components/row.tsx";
import { barButton, StackScreen, TabPage } from "#/components/screen.tsx";
import { Headline } from "#/components/summary.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import type { ScreenProps } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** What is paid for again and again: what it costs a year, when it is next, and what was charged after a cancellation. */
export default function SubscriptionsScreen() {
  useLocale();
  const [adding, setAdding] = useState(false);
  return (
    <StackScreen
      title={m.nav_subscriptions()}
      actions={[barButton(m.sub_add(), "plus", () => setAdding(true))]}
    >
      <WithLedger>
        {(props) => <Subscriptions {...props} adding={adding} onAdded={() => setAdding(false)} />}
      </WithLedger>
    </StackScreen>
  );
}

function Subscriptions({
  adding,
  onAdded,
  ...props
}: ScreenProps & { adding: boolean; onAdded: () => void }) {
  const { ledger } = props;
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const today = useToday();
  const text = useMoneyText(ledger);
  const found = useSubscriptions(props);
  if (!found) {
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator color={theme.muted} />
      </View>
    );
  }
  return (
    <>
      <TabPage>
        {found.counted ? (
          <Headline label={m.sub_annual()} value={whole(found.annual)} ledger={ledger}>
            <AppText size="sub" tone="muted">
              {`${m.sub_paid()}: ${text(whole(found.paid))}`}
            </AppText>
          </Headline>
        ) : (
          <AppText tone="muted" style={{ paddingHorizontal: GUTTER * 2, paddingTop: 12 }}>
            {found.items.length === 0 ? m.sub_empty() : m.sub_explain()}
          </AppText>
        )}
        <View style={{ gap: 28, paddingTop: 24 }}>
          {found.groups.map(({ title, items }) => (
            <Group key={title()} title={title()}>
              {items.map((item) => (
                <PressRow
                  key={item.key}
                  onPress={() =>
                    router.push({ pathname: "/subscription", params: { key: item.key } })
                  }
                >
                  <RowText
                    title={item.payee}
                    detail={subscriptionDetail(item, locale)}
                    lines={0}
                    below={
                      item.unexpected ? (
                        <AppText size="sub" tone="caution">
                          {m.sub_charged_again()}
                        </AppText>
                      ) : (
                        item.status === "active" &&
                        !item.marker && (
                          <AppText size="sub" tone="muted">
                            {m.sub_missing()}
                          </AppText>
                        )
                      )
                    }
                  />
                  <Amount
                    value={item.price}
                    currency={ledger.currencyOf(item.price.instrument)}
                    style={{ maxWidth: "42%" }}
                  />
                  <Chevron />
                </PressRow>
              ))}
            </Group>
          ))}
          <AppText size="label" tone="muted" style={{ paddingHorizontal: GUTTER * 2 }}>
            {m.lab_local()}
          </AppText>
        </View>
      </TabPage>
      {/* beside the page, not in it: with the keyboard up, the page would take the first tap on a row */}
      <PurchasePicker
        open={adding}
        title={m.sub_pick()}
        ledger={ledger}
        purchases={found.purchases}
        onSave={(ids) => {
          const picked = new Set(ids);
          addSubscriptions(
            found.purchases().filter((t) => picked.has(t.id)),
            ledger,
            today,
          );
        }}
        onClose={onAdded}
      />
    </>
  );
}
