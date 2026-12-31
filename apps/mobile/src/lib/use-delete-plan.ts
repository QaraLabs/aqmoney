import { Alert } from "react-native";

import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { deleteReminderChanges, repeatOf } from "@aqmoney/core/lib/schedule.ts";
import { useReminderMarkers, useSavePlan } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Reminder } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { undoneIfRefused } from "#/components/toast.tsx";

/** Deletes a plan with all it still has to come, once the reader says so: there is no taking that back. */
export function useDeletePlan() {
  const { mutateAsync: save } = useSavePlan();
  const markers = useReminderMarkers().data;
  const today = useToday();
  return (plan: Reminder, onDeleted?: () => void) =>
    Alert.alert(
      repeatOf(plan) === "once" ? m.plan_delete_title() : m.plan_delete_series_title(),
      m.plan_delete_description(),
      [
        { text: m.cancel(), style: "cancel" },
        {
          text: m.editor_delete(),
          style: "destructive",
          onPress: () => {
            undoneIfRefused(
              save(deleteReminderChanges(plan, markers ?? [], today)),
              m.editor_delete_failed(),
            );
            onDeleted?.();
          },
        },
      ],
    );
}
