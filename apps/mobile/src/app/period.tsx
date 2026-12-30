import { useRouter } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Group } from "#/components/group.tsx";
import { SheetHeader } from "#/components/sheet.tsx";
import { DateRow } from "#/editor/rows.tsx";
import { useLocale } from "#/lib/use-locale.ts";
import { changeList, useList } from "#/lib/view.ts";

/** The days the list of transactions is narrowed to, both of the reader's choice. The list follows behind it. */
export default function PeriodSheet() {
  useLocale();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { days } = useList();
  return (
    <View collapsable={false} style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
      <SheetHeader title={m.period_picker_label()} onClose={() => router.back()} />
      {days && (
        <Group sheet>
          <DateRow
            label={m.period_first_day()}
            value={days.from}
            onChange={(from) => changeList({ days: { from, to: from > days.to ? from : days.to } })}
          />
          <DateRow
            label={m.period_last_day()}
            value={days.to}
            onChange={(to) => changeList({ days: { from: to < days.from ? to : days.from, to } })}
          />
        </Group>
      )}
    </View>
  );
}
