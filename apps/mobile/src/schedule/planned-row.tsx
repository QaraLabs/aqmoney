import { MenuView } from "@react-native-menu/menu";
import { useRouter } from "expo-router";
import { View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Reminder, ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { IconButton } from "#/components/button.tsx";
import { PressRow } from "#/components/row.tsx";
import { TransactionContent } from "#/components/transaction-row.tsx";
import { useTheme } from "#/lib/theme.ts";
import { useDeletePlan } from "#/lib/use-delete-plan.ts";
import { useSkipOccurrence } from "#/lib/use-skip.ts";

/** A tap offers all that can be done with a planned operation; its button records it at once. */
export function PlannedRow({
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
  /** What it repeats by, unless it is planned once. */
  series: Reminder | undefined;
  onLink: (marker: ReminderMarker) => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const skip = useSkipOccurrence();
  const deletePlan = useDeletePlan();
  const record = () =>
    router.push({ pathname: "/transaction/[id]", params: { id: "new", plan: marker.id } });
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingRight: 6 }}>
      <MenuView
        style={{ flex: 1 }}
        actions={[
          { id: "record", title: m.plan_record(), image: "checkmark" },
          { id: "link", title: m.plan_link_title(), image: "link" },
          {
            id: "edit",
            title: series ? m.plan_edit_occurrence() : m.plan_edit_title(),
            image: "pencil",
          },
          ...(series ? [{ id: "series", title: m.plan_edit_series(), image: "repeat" }] : []),
          { id: "skip", title: m.plan_skip(), image: "forward.end" },
          ...(series
            ? [
                {
                  id: "delete",
                  title: m.plan_delete_series(),
                  image: "trash",
                  attributes: { destructive: true },
                },
              ]
            : []),
        ]}
        onPressAction={({ nativeEvent: { event } }) => {
          switch (event) {
            case "record":
              return record();
            case "link":
              return onLink(marker);
            case "edit":
              return router.push({
                pathname: "/plan/[id]",
                params: { id: marker.reminder, ...(series && { occurrence: marker.id }) },
              });
            case "series":
              return router.push({ pathname: "/plan/[id]", params: { id: marker.reminder } });
            case "skip":
              return skip(marker);
            case "delete":
              return series && deletePlan(series);
          }
        }}
      >
        <PressRow style={{ paddingRight: 4 }}>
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
