import { MenuView } from "@react-native-menu/menu";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, SectionList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";
import { formatDate, formatDay } from "@aqmoney/core/lib/format-date.ts";
import { transactionKind } from "@aqmoney/core/lib/money.ts";
import { repeatOf } from "@aqmoney/core/lib/schedule.ts";
import { NO_FILTERS } from "@aqmoney/core/lib/transaction-filters.ts";
import { matchesSearch } from "@aqmoney/core/lib/transaction-query.ts";
import { dayNote, MISSED_SHOWN } from "@aqmoney/core/schedule/agenda.ts";
import {
  canLinkToPlan,
  useLinkPlanTransaction,
  useReminders,
} from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button, IconButton } from "#/components/button.tsx";
import { Empty } from "#/components/gone.tsx";
import { GroupHeading, GroupRow } from "#/components/group.tsx";
import { PlanCalendar } from "#/components/plan-calendar.tsx";
import { GUTTER, PressRow } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { SearchField } from "#/components/search-field.tsx";
import { PickerSheet } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { TransactionContent, TRANSACTION_INSET } from "#/components/transaction-row.tsx";
import { WithLedger } from "#/components/with-ledger.tsx";
import { useAgenda } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { useSkipOccurrence } from "#/lib/use-skip.ts";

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
    () => new Set(reminders?.filter((r) => repeatOf(r) !== "once").map((r) => r.id)),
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
                series={repeating.has(marker.reminder)}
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
      <LinkPicker marker={linking} ledger={ledger} onClose={() => setLinking(undefined)} />
    </>
  );
}

/** A tap opens the operation to change it; its button records it, and a long press offers the rest. */
function PlannedRow({
  marker,
  transaction,
  ledger,
  missed,
  series,
  onLink,
}: {
  marker: ReminderMarker;
  transaction: Transaction;
  ledger: Ledger;
  missed: boolean;
  series: boolean;
  onLink: (marker: ReminderMarker) => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const skip = useSkipOccurrence();
  const record = () =>
    router.push({ pathname: "/transaction/[id]", params: { id: "new", plan: marker.id } });
  const edit = () =>
    router.push({
      pathname: "/plan/[id]",
      params: series ? { id: marker.reminder, occurrence: marker.id } : { id: marker.reminder },
    });
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingRight: 6 }}>
      <MenuView
        shouldOpenOnLongPress
        style={{ flex: 1 }}
        actions={[
          { id: "record", title: m.plan_record(), image: "checkmark" },
          {
            id: "edit",
            title: series ? m.plan_edit_occurrence() : m.plan_edit_title(),
            image: "pencil",
          },
          ...(series ? [{ id: "series", title: m.plan_edit_series(), image: "repeat" }] : []),
          { id: "link", title: m.plan_link_title(), image: "link" },
          { id: "skip", title: m.plan_skip(), image: "forward.end" },
        ]}
        onPressAction={({ nativeEvent: { event } }) => {
          switch (event) {
            case "record":
              return record();
            case "edit":
              return edit();
            case "series":
              return router.push({ pathname: "/plan/[id]", params: { id: marker.reminder } });
            case "link":
              return onLink(marker);
            case "skip":
              return skip(marker);
          }
        }}
      >
        <PressRow
          onPress={edit}
          onLongPress={() => {}}
          style={{ paddingRight: 4 }}
          accessibilityActions={[
            { name: "record", label: m.plan_record() },
            { name: "skip", label: m.plan_skip() },
          ]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) =>
            actionName === "skip" ? skip(marker) : record()
          }
        >
          <TransactionContent
            transaction={transaction}
            ledger={ledger}
            planned={missed ? "missed" : "upcoming"}
          />
        </PressRow>
      </MenuView>
      <IconButton
        name="checkmark-circle-outline"
        size={26}
        label={m.plan_record()}
        color={theme.muted}
        onPress={record}
      />
    </View>
  );
}

const PAGE = 60;

/** Says which recorded transaction a planned operation turned out to be. */
function LinkPicker({
  marker,
  ledger,
  onClose,
}: {
  marker: ReminderMarker | undefined;
  ledger: Ledger;
  onClose: () => void;
}) {
  const locale = useLocale();
  const insets = useSafeAreaInsets();
  const link = useLinkPlanTransaction();
  const { data } = useTransactions();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const kind = marker && transactionKind(marker, ledger.accountsById);
  const matches = useMemo(
    () =>
      kind === undefined
        ? undefined
        : data?.filter(
            (t) =>
              canLinkToPlan(t) &&
              transactionKind(t, ledger.accountsById) === kind &&
              matchesSearch(t, query, ledger),
          ),
    [data, kind, ledger, query],
  );
  const close = () => {
    setQuery("");
    setLimit(PAGE);
    onClose();
  };
  return (
    <PickerSheet open={marker !== undefined} title={m.plan_link_title()} onClose={close}>
      <View style={{ gap: 10, paddingHorizontal: GUTTER, paddingBottom: 8 }}>
        {marker && (
          <AppText size="label" tone="muted">
            {m.plan_link_description({ date: formatDate(marker.date, locale) })}
          </AppText>
        )}
        <View style={{ flexDirection: "row" }}>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={m.tx_search_placeholder()}
            label={m.tx_search_label()}
          />
        </View>
      </View>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={matches?.slice(0, limit)}
        keyExtractor={(t) => t.id}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        onEndReached={() => setLimit((shown) => shown + PAGE)}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListEmptyComponent={
          matches ? (
            <AppText tone="muted" center style={{ padding: 40 }}>
              {m.plan_link_empty()}
            </AppText>
          ) : null
        }
        renderItem={({ item, index }) => (
          <GroupRow
            sheet
            first={index === 0}
            last={index === (matches?.length ?? 0) - 1}
            inset={TRANSACTION_INSET}
          >
            <PressRow
              disabled={link.isPending}
              onPress={() => {
                if (!marker) {
                  return;
                }
                // the screen may be left before the answer, so not callbacks of `mutate`
                link.mutateAsync({ markerId: marker.id, transactionId: item.id }).then(
                  () => showToast({ title: m.plan_link_done(), tone: "success" }),
                  () => showToast({ title: m.plan_link_failed(), tone: "error" }),
                );
                close();
              }}
            >
              <TransactionContent transaction={item} ledger={ledger} dated />
            </PressRow>
          </GroupRow>
        )}
      />
    </PickerSheet>
  );
}
