import { useRouter } from "expo-router";
import { ActivityIndicator, View } from "react-native";

import { eventDetail, saveEvent, useEvents } from "@aqmoney/core/events/use-events.ts";
import type { EventSummary } from "@aqmoney/core/events/use-events.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount, whole } from "#/components/amount.tsx";
import { Button } from "#/components/button.tsx";
import { Group } from "#/components/group.tsx";
import { Chevron, GUTTER, PressRow, RowText } from "#/components/row.tsx";
import { barButton, StackScreen, TabPage } from "#/components/screen.tsx";
import { AppText } from "#/components/text.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import type { ScreenProps } from "#/lib/data.ts";
import { succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

/** What a trip, a move or a renovation cost: purchases and refunds put together, whatever their categories. */
export default function EventsScreen() {
  useLocale();
  const router = useRouter();
  return (
    <StackScreen
      title={m.nav_events()}
      actions={[
        barButton(m.projection_plan_new(), "plus", () => router.push({ pathname: "/event/edit" })),
      ]}
    >
      <WithLedger>{(props) => <Events {...props} />}</WithLedger>
    </StackScreen>
  );
}

function Events(props: ScreenProps) {
  const { ledger } = props;
  const theme = useTheme();
  const locale = useLocale();
  const router = useRouter();
  const found = useEvents(props);
  if (!found) {
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator color={theme.muted} />
      </View>
    );
  }
  const total = (summary: EventSummary) => (
    <Amount
      value={whole(summary.total)}
      currency={ledger.currencyOf(summary.total.instrument)}
      style={{ maxWidth: "42%" }}
    />
  );
  return (
    <TabPage>
      <View style={{ gap: 28, paddingTop: 12 }}>
        <AppText tone="muted" style={{ paddingHorizontal: GUTTER * 2 }}>
          {m.event_about()}
        </AppText>
        <Group title={m.event_list()}>
          {found.summaries.map((summary) => (
            <PressRow
              key={summary.event.id}
              onPress={() =>
                router.push({ pathname: "/event/[id]", params: { id: summary.event.id } })
              }
            >
              <RowText title={summary.event.name} detail={eventDetail(summary, locale)} lines={2} />
              {total(summary)}
              <Chevron />
            </PressRow>
          ))}
        </Group>
        <Group title={m.event_suggested()} note={m.event_suggested_about()}>
          {found.suggested.map((summary) => (
            <View
              key={summary.event.transactions[0]}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingHorizontal: GUTTER,
                paddingVertical: 9,
              }}
            >
              <RowText title={summary.event.name} detail={eventDetail(summary, locale)} lines={2} />
              {total(summary)}
              <Button
                small
                variant="secondary"
                accessibilityLabel={`${m.sub_add()}: ${summary.event.name}`}
                onPress={() => {
                  saveEvent({ ...summary.event, id: crypto.randomUUID() });
                  succeeded();
                }}
              >
                {m.sub_add()}
              </Button>
            </View>
          ))}
        </Group>
        <AppText size="label" tone="muted" style={{ paddingHorizontal: GUTTER * 2 }}>
          {m.lab_local()}
        </AppText>
      </View>
    </TabPage>
  );
}
