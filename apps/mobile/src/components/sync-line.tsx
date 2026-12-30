import { useState } from "react";
import { Pressable } from "react-native";

import { useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useSyncNow } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { useSyncLabel } from "@aqmoney/core/sync-status/use-sync-label.ts";

import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { Icon } from "./icon.tsx";
import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";

/** Pulling the list down syncs. The sync itself reports what went wrong (SyncLine). */
export function usePullToSync() {
  const sync = useSyncNow();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = () => {
    setRefreshing(true);
    sync.mutate(undefined, { onSettled: () => setRefreshing(false) });
  };
  return { refreshing, refresh };
}

/** Says when the figures may be behind: a sync that failed, or saves that wait for a network. */
export function SyncLine() {
  useLocale();
  const theme = useTheme();
  const session = useSession();
  const { status, label } = useSyncLabel();
  const sync = useSyncNow();
  // an expired sign-in has the banner above
  if (!status.error || session !== "ready") {
    return null;
  }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => sync.mutate()}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: GUTTER,
        paddingVertical: 8,
      }}
    >
      <Icon
        name={status.syncing ? "sync" : "cloud-offline"}
        size={16}
        color={status.syncing ? theme.muted : theme.caution}
      />
      <AppText size="label" tone="muted" style={{ flex: 1 }}>
        {label}
      </AppText>
    </Pressable>
  );
}
