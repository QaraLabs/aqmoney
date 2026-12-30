import { ActivityIndicator, View } from "react-native";

import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useSyncNow } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { syncErrorMessage } from "@aqmoney/core/sync-status/sync-error-message.ts";

import type { ScreenProps } from "#/lib/data.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { Button } from "./button.tsx";
import { Icon } from "./icon.tsx";
import { AppText } from "./text.tsx";

/** What a screen shows once the reader's data is here, and what it shows until then. */
export function WithLedger({ children }: { children: (props: ScreenProps) => React.ReactNode }) {
  useLocale();
  const { ledger, error } = useLedger();
  const theme = useTheme();
  const sync = useSyncNow();
  const base = ledger?.instruments.get(ledger.currency);
  if (ledger && base) {
    return children({ ledger, base });
  }
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        padding: 32,
        backgroundColor: theme.background,
      }}
    >
      {error ? (
        <>
          <Icon name="cloud-offline" size={36} color={theme.faint} />
          <AppText tone="muted" center>
            {syncErrorMessage(error.code)}
          </AppText>
          <Button small variant="secondary" busy={sync.isPending} onPress={() => sync.mutate()}>
            {m.demo_retry()}
          </Button>
        </>
      ) : (
        <ActivityIndicator color={theme.muted} />
      )}
    </View>
  );
}
