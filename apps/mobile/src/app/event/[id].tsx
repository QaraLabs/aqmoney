import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";

import {
  eventDetail,
  eventPurchases,
  removeEvent,
  saveEvent,
  useEvents,
  withPurchases,
} from "@aqmoney/core/events/use-events.ts";
import type { EventSummary } from "@aqmoney/core/events/use-events.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, whole } from "#/components/amount.tsx";
import { CategoryChip, Chip } from "#/components/glyphs.tsx";
import { Group, GroupHeading } from "#/components/group.tsx";
import { Gone } from "#/components/gone.tsx";
import { PurchasePicker } from "#/components/purchase-picker.tsx";
import { GUTTER, PressRow } from "#/components/row.tsx";
import { StackScreen, TabPage } from "#/components/screen.tsx";
import { Headline } from "#/components/summary.tsx";
import { AppText } from "#/components/text.tsx";
import { TransactionRow } from "#/components/transaction-row.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import type { ScreenProps } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** One event: what it came to, what is left of its budget, and what is in it. */
export default function EventScreen() {
  useLocale();
  return <WithLedger>{(props) => <Open {...props} />}</WithLedger>;
}

function Open(props: ScreenProps) {
  const { ledger } = props;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const found = useEvents(props);
  const [picking, setPicking] = useState(false);
  const summary = found?.summaries.find(({ event }) => event.id === id);
  if (!found || !summary) {
    return found ? <Gone /> : null;
  }
  const { event } = summary;
  const { transactions } = found;
  const remove = () =>
    Alert.alert(m.confirm_delete_title({ name: event.name }), m.event_remove(), [
      { text: m.cancel(), style: "cancel" },
      { text: m.editor_delete(), style: "destructive", onPress: () => removeEvent(event.id) },
    ]);
  return (
    <StackScreen title={event.name}>
      <Stack.Screen
        options={{
          unstable_headerRightItems: () => [
            {
              type: "menu",
              label: m.editor_more(),
              icon: { type: "sfSymbol", name: "ellipsis" },
              menu: {
                items: [
                  {
                    type: "action",
                    label: m.event_select(),
                    icon: { type: "sfSymbol", name: "checklist" },
                    onPress: () => setPicking(true),
                  },
                  {
                    type: "action",
                    label: m.savings_set_edit(),
                    icon: { type: "sfSymbol", name: "pencil" },
                    onPress: () =>
                      router.push({ pathname: "/event/edit", params: { id: event.id } }),
                  },
                  {
                    type: "action",
                    label: m.editor_delete(),
                    icon: { type: "sfSymbol", name: "trash" },
                    destructive: true,
                    onPress: remove,
                  },
                ],
              },
            },
          ],
        }}
      />
      <TabPage>
        <Details summary={summary} ledger={ledger} />
      </TabPage>
      <PurchasePicker
        open={picking}
        title={event.name}
        ledger={ledger}
        purchases={() => eventPurchases(event, transactions, ledger).purchases}
        initial={picking ? eventPurchases(event, transactions, ledger).picked : undefined}
        onSave={(ids) => saveEvent(withPurchases(event, ids, transactions))}
        onClose={() => setPicking(false)}
      />
    </StackScreen>
  );
}

const PAGE = 20;
const CHIP = 38;

function Details({ summary, ledger }: { summary: EventSummary; ledger: ScreenProps["ledger"] }) {
  const theme = useTheme();
  const locale = useLocale();
  const [limit, setLimit] = useState(PAGE);
  const { budget, remaining, categories, rows, total } = summary;
  const currency = ledger.currencyOf(total.instrument);
  return (
    <>
      <Headline label={m.savings_total()} value={whole(total)} ledger={ledger}>
        <AppText size="sub" tone="muted" center>
          {eventDetail(summary, locale)}
        </AppText>
      </Headline>
      <View style={{ gap: 28, paddingTop: 24 }}>
        {budget && remaining && (
          <Group>
            <Line label={m.nav_budget()}>
              <Amount value={whole(budget.money)} currency={currency} />
            </Line>
            <Line label={m.plan_budget_left()}>
              <Amount
                value={whole(remaining)}
                currency={currency}
                tone={remaining.units < 0 ? "negative" : "text"}
              />
            </Line>
          </Group>
        )}
        <Group
          title={m.analytics_by_category_title({ kind: m.overview_expenses() })}
          inset={GUTTER + CHIP + 14}
        >
          {categories.map(({ id, value }) => {
            const tag = ledger.tagsById.get(id);
            return (
              <Line
                key={id}
                label={tag?.title ?? m.tx_no_category()}
                chip={
                  tag ? (
                    <CategoryChip tag={tag} ledger={ledger} size={CHIP} />
                  ) : (
                    <Chip size={CHIP} color={theme.selected} ink={theme.text} icon="receipt" />
                  )
                }
              >
                <Amount value={whole(value)} currency={currency} />
              </Line>
            );
          })}
        </Group>
        {rows.length > 0 && (
          <View>
            <GroupHeading title={m.nav_transactions()} />
            {rows.slice(0, limit).map((transaction, index, shown) => (
              <TransactionRow
                key={transaction.id}
                transaction={transaction}
                ledger={ledger}
                dated
                first={index === 0}
                last={index === shown.length - 1}
              />
            ))}
            {rows.length > limit && (
              <PressRow
                onPress={() => setLimit(limit + PAGE)}
                style={{ paddingHorizontal: GUTTER * 2 }}
              >
                <AppText tone="muted">{m.plan_link_more()}</AppText>
              </PressRow>
            )}
          </View>
        )}
      </View>
    </>
  );
}

function Line({
  label,
  chip,
  children,
}: {
  label: string;
  chip?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View
      accessible
      style={{
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        paddingHorizontal: GUTTER,
        paddingVertical: 9,
      }}
    >
      {chip}
      <AppText numberOfLines={1} style={{ flex: 1 }}>
        {label}
      </AppText>
      <View style={{ maxWidth: "55%" }}>{children}</View>
    </View>
  );
}
