import { useCallback } from "react";

import { restoreMarkerChanges, skipMarkerChanges } from "@aqmoney/core/lib/schedule.ts";
import { useSavePlan } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { showToast, showUndone } from "#/components/toast.tsx";

const failed = () => showUndone(m.editor_save_failed());

/** Passes over one planned operation, and offers to take that back. */
export function useSkipOccurrence() {
  const { mutateAsync: save } = useSavePlan();
  return useCallback(
    (marker: ReminderMarker) => {
      save(skipMarkerChanges(marker)).then(
        () =>
          showToast({
            title: m.plan_skipped(),
            action: {
              label: m.undo(),
              run: () => void save(restoreMarkerChanges(marker)).catch(failed),
            },
          }),
        failed,
      );
    },
    [save],
  );
}
