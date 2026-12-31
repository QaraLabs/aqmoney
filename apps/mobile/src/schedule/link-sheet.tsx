import { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { transactionOf } from "@aqmoney/core/lib/schedule.ts";
import { matchesSearch } from "@aqmoney/core/lib/transaction-query.ts";
import { linkCandidates } from "@aqmoney/core/schedule/match.ts";
import { useLinkPlanTransaction } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Group, GroupHeading, GroupRow } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { GUTTER, PressRow } from "#/components/row.tsx";
import { SearchField } from "#/components/search-field.tsx";
import { PickerSheet } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { TransactionContent, TRANSACTION_INSET } from "#/components/transaction-row.tsx";
import { succeeded, tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

/** Says which recorded transaction a planned operation turned out to be: the plan over the ones it could be. */
export function LinkSheet({
  marker,
  ledger,
  onClose,
}: {
  marker: ReminderMarker | undefined;
  ledger: Ledger;
  onClose: () => void;
}) {
  return (
    <PickerSheet open={marker !== undefined} title={m.plan_link_title()} onClose={onClose}>
      {marker && <Candidates marker={marker} ledger={ledger} onClose={onClose} />}
    </PickerSheet>
  );
}

const PAGE = 60;

function Candidates({
  marker,
  ledger,
  onClose,
}: {
  marker: ReminderMarker;
  ledger: Ledger;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const link = useLinkPlanTransaction();
  const { data } = useTransactions();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<string>();
  const candidates = useMemo(
    () => data && linkCandidates(marker, data, ledger),
    [data, marker, ledger],
  );
  const matches = useMemo(
    () =>
      candidates &&
      [...candidates.likely, ...candidates.others].filter((t) => matchesSearch(t, query, ledger)),
    [candidates, query, ledger],
  );
  // the likeliest is chosen for the reader; one no longer listed cannot be linked unseen
  const chosen = matches?.find((t) => t.id === (picked ?? candidates?.likely[0]?.id));
  const submit = () => {
    if (!chosen) {
      return;
    }
    // the screen may be left before the answer, so not callbacks of `mutate`
    link.mutateAsync({ markerId: marker.id, transactionId: chosen.id }).then(
      () => showToast({ title: m.plan_link_done(), tone: "success" }),
      () => showToast({ title: m.plan_link_failed(), tone: "error" }),
    );
    succeeded();
    onClose();
  };
  return (
    <>
      <FlatList
        style={{ flex: 1 }}
        data={matches?.slice(0, limit)}
        extraData={chosen}
        keyExtractor={(t) => t.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReached={() => setLimit((shown) => shown + PAGE)}
        contentContainerStyle={{ paddingBottom: 16 }}
        ListHeaderComponent={
          <View style={{ paddingBottom: 10 }}>
            <Group sheet title={m.plan_year_plan()}>
              <View
                style={{
                  paddingHorizontal: GUTTER,
                  paddingVertical: 9,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 14,
                }}
              >
                <TransactionContent
                  transaction={transactionOf(marker, marker.date)}
                  ledger={ledger}
                  planned="upcoming"
                  dated
                />
              </View>
            </Group>
            <View style={{ paddingTop: 24 }}>
              <GroupHeading title={m.plan_year_actual()} />
              <View style={{ flexDirection: "row", paddingHorizontal: GUTTER }}>
                <SearchField
                  value={query}
                  onChange={setQuery}
                  placeholder={m.tx_search_placeholder()}
                  label={m.tx_search_label()}
                />
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          matches ? (
            <AppText tone="muted" center style={{ padding: 40 }}>
              {m.plan_link_empty()}
            </AppText>
          ) : null
        }
        renderItem={({ item, index }) => {
          const on = item === chosen;
          return (
            <GroupRow
              sheet
              first={index === 0}
              last={index === (matches?.length ?? 0) - 1}
              inset={TRANSACTION_INSET}
            >
              <PressRow
                accessibilityState={{ selected: on }}
                onPress={() => {
                  tick();
                  setPicked(item.id);
                }}
                style={on && { backgroundColor: theme.selected }}
              >
                <TransactionContent transaction={item} ledger={ledger} dated />
                <View style={{ width: 16 }}>
                  {on && <Icon name="checkmark" size={16} weight="semibold" color={theme.text} />}
                </View>
              </PressRow>
            </GroupRow>
          );
        }}
      />
      <View
        style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12) }}
      >
        <Button disabled={!chosen} onPress={submit}>
          {m.plan_link_action()}
        </Button>
      </View>
    </>
  );
}
