import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { SectionList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";
import { formatDate, formatDay } from "@aqmoney/core/lib/format-date.ts";
import { repeatOf } from "@aqmoney/core/lib/schedule.ts";
import { NO_FILTERS } from "@aqmoney/core/lib/transaction-filters.ts";
import { dayNote, MISSED_SHOWN } from "@aqmoney/core/schedule/agenda.ts";
import { useReminders } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Empty } from "#/components/gone.tsx";
import { GroupHeading, GroupRow } from "#/components/group.tsx";
import { PlanCalendar } from "#/components/plan-calendar.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { AppText } from "#/components/text.tsx";
import { TRANSACTION_INSET } from "#/components/transaction-row.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { useAgenda } from "#/lib/data.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { LinkSheet } from "#/schedule/link-sheet.tsx";
import { PlannedRow } from "#/schedule/planned-row.tsx";

/** What is planned: the missed ones on top, then the days to come. */
export default function ScheduleScreen() {
  const router = useRouter();
  useLocale();
  return (
    <StackScreen
      title={m.nav_schedule()}
      actions={[
        {
          type: "button",
          label: m.plan_new_title(),
          icon: { type: "sfSymbol", name: "plus" },
          onPress: () => router.push({ pathname: "/plan/[id]", params: { id: "new" } }),
        },
      ]}
    >
      <WithLedger>{({ ledger }) => <Agenda ledger={ledger} />}</WithLedger>
    </StackScreen>
  );
}

function Agenda({ ledger }: { ledger: Ledger }) {
  const locale = useLocale();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const today = useToday();
  // all of it, whatever the list on Home is narrowed to
  const agenda = useAgenda(ledger, NO_FILTERS);
  const reminders = useReminders().data;
  const [all, setAll] = useState(false);
  /** The day picked in the calendar; null for all of them. */
  const [day, setDay] = useState<string | null>(null);
  const [linking, setLinking] = useState<ReminderMarker>();
  const repeating = useMemo(
    () => new Map(reminders?.filter((r) => repeatOf(r) !== "once").map((r) => [r.id, r])),
    [reminders],
  );
  const missed = agenda?.missed ?? [];
  const onDay = missed.filter((t) => t.date === day);
  const sections = [
    ...(day !== null && onDay.length > 0 ? [{ key: "missed", day: null, data: onDay }] : []),
    ...(day === null && missed.length > 0
      ? [{ key: "missed", day: null, data: all ? missed : missed.slice(0, MISSED_SHOWN) }]
      : []),
    ...(agenda?.days ?? [])
      .filter((each) => day === null || each.date === day)
      .map((each) => ({ key: each.date, day: each, data: each.transactions })),
  ];
  return (
    <>
      <SectionList<Transaction, { key: string; day: DayGroup | null }>
        sections={sections.map((section) => ({ ...section, data: [...section.data] }))}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          <>
            {agenda && agenda.markers.size > 0 && (
              <PlanCalendar agenda={agenda} ledger={ledger} day={day} onDay={setDay} />
            )}
          </>
        }
        contentInsetAdjustmentBehavior="automatic"
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section: { day } }) => {
          const note = day && dayNote(day.date, today, locale);
          return (
            <View style={{ paddingTop: 20 }}>
              <GroupHeading
                title={day ? formatDay(day.date, locale) : m.plan_missed_title()}
                end={
                  note && (
                    <AppText size="label" tone="muted" numberOfLines={1}>
                      {note}
                    </AppText>
                  )
                }
              />
            </View>
          );
        }}
        renderSectionFooter={({ section }) =>
          !section.day && day === null && missed.length > MISSED_SHOWN ? (
            <Button small variant="quiet" onPress={() => setAll(!all)}>
              {all ? m.plan_missed_fewer() : m.plan_missed_all()}
            </Button>
          ) : null
        }
        renderItem={({ item, index, section }) => {
          const marker = agenda?.markers.get(item.id);
          return marker ? (
            <GroupRow
              first={index === 0}
              last={index === section.data.length - 1}
              inset={TRANSACTION_INSET}
            >
              <PlannedRow
                marker={marker}
                transaction={item}
                ledger={ledger}
                missed={item.date < today}
                series={repeating.get(marker.reminder)}
                onLink={setLinking}
              />
            </GroupRow>
          ) : null;
        }}
        ListEmptyComponent={
          agenda &&
          (day !== null ? (
            <AppText tone="muted" center style={{ paddingVertical: 32, paddingHorizontal: 32 }}>
              {m.plan_day_none({ date: formatDate(day, locale) })}
            </AppText>
          ) : (
            <Empty
              icon="calendar"
              title={m.plan_empty_title()}
              description={m.plan_empty_description()}
            >
              <Button
                small
                icon="add"
                onPress={() => router.push({ pathname: "/plan/[id]", params: { id: "new" } })}
              >
                {m.plan_new_title()}
              </Button>
            </Empty>
          ))
        }
      />
      <LinkSheet marker={linking} ledger={ledger} onClose={() => setLinking(undefined)} />
    </>
  );
}
