import { useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { matchesSearch } from "@aqmoney/core/lib/transaction-query.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

import { Button } from "./button.tsx";
import { GroupRow } from "./group.tsx";
import { Icon } from "./icon.tsx";
import { GUTTER, PressRow } from "./row.tsx";
import { SearchField } from "./search-field.tsx";
import { PickerSheet } from "./sheet.tsx";
import { AppText } from "./text.tsx";
import { TRANSACTION_INSET, TransactionContent } from "./transaction-row.tsx";

const PAGE = 60;

/** Picks any number of transactions by hand. */
export function PurchasePicker({
  open,
  onClose,
  ...props
}: {
  open: boolean;
  title: string;
  ledger: Ledger;
  purchases: () => ReadonlyArray<Transaction>;
  /** Picked already. */
  initial?: ReadonlyArray<string>;
  onSave: (ids: Array<string>) => void;
  onClose: () => void;
}) {
  return (
    <PickerSheet open={open} title={props.title} onClose={onClose}>
      {open && <Purchases {...props} onClose={onClose} />}
    </PickerSheet>
  );
}

function Purchases({
  ledger,
  purchases,
  initial = [],
  onSave,
  onClose,
}: Omit<React.ComponentProps<typeof PurchasePicker>, "open" | "title">) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [all] = useState(purchases);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(initial));
  const [onlyPicked, setOnlyPicked] = useState(false);
  const matches = useMemo(
    () =>
      all.filter(
        (t) =>
          (!onlyPicked || picked.has(t.id)) &&
          (t.date.includes(query.trim()) || matchesSearch(t, query, ledger)),
      ),
    [all, query, onlyPicked, picked, ledger],
  );
  return (
    <>
      <FlatList
        style={{ flex: 1 }}
        data={matches.slice(0, limit)}
        extraData={picked}
        keyExtractor={(t) => t.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReached={() => setLimit((shown) => shown + PAGE)}
        contentContainerStyle={{ paddingBottom: 16 }}
        ListHeaderComponent={
          <View style={{ flexDirection: "row", paddingHorizontal: GUTTER, paddingBottom: 14 }}>
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder={m.tx_search_placeholder()}
              label={m.tx_search_label()}
            />
          </View>
        }
        ListEmptyComponent={
          <AppText tone="muted" center style={{ padding: 40 }}>
            {m.plan_link_empty()}
          </AppText>
        }
        renderItem={({ item, index }) => {
          const on = picked.has(item.id);
          return (
            <GroupRow
              sheet
              first={index === 0}
              last={index === matches.length - 1}
              inset={TRANSACTION_INSET}
            >
              <PressRow
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  tick();
                  const next = new Set(picked);
                  if (!next.delete(item.id)) {
                    next.add(item.id);
                  }
                  setPicked(next);
                }}
              >
                <TransactionContent transaction={item} ledger={ledger} dated />
                <Icon
                  name={on ? "checkmark-circle" : "ellipse-outline"}
                  size={20}
                  color={on ? theme.text : theme.faint}
                />
              </PressRow>
            </GroupRow>
          );
        }}
      />
      <View
        style={{
          gap: 8,
          paddingHorizontal: GUTTER,
          paddingTop: 8,
          paddingBottom: Math.max(insets.bottom, 12),
        }}
      >
        <Button
          small
          variant={onlyPicked ? "secondary" : "quiet"}
          accessibilityState={{ selected: onlyPicked }}
          onPress={() => setOnlyPicked(!onlyPicked)}
        >
          {m.tx_selected_count({ count: picked.size })}
        </Button>
        <Button
          onPress={() => {
            onSave([...picked]);
            onClose();
          }}
        >
          {m.editor_save()}
        </Button>
      </View>
    </>
  );
}
