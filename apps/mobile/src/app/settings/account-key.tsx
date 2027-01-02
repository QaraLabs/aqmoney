import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeKey } from "@aqmoney/core/connect/account-key.ts";
import type { NewKey } from "@aqmoney/core/connect/account-key.ts";
import { zenmoneyKeys } from "@aqmoney/core/shared/api/zenmoney/keys.ts";
import {
  useAccountKey,
  useReplaceAccountKey,
  useSyncServer,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { KeepKey } from "#/connect/keep-key.tsx";
import { KeyView } from "#/connect/key-view.tsx";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { ConfirmReader } from "#/lock/confirm-reader.tsx";

// Settings → Account → Account key: shows the key for entering on another device, and lets the reader replace it. Both
// ask who is there, and again once the reader left the app.
export default function AccountKeyScreen() {
  useLocale();
  const insets = useSafeAreaInsets();
  const server = useSyncServer();
  // Above what asks who is there: the reader leaves the app to save it, and comes back to the same one.
  const [made, setMade] = useState<NewKey>();
  return (
    <StackScreen title={made ? m.key_replace() : m.account_key()}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{
          gap: 20,
          paddingHorizontal: GUTTER,
          paddingTop: 12,
          paddingBottom: insets.bottom + 24,
        }}
      >
        <AppText tone="muted">
          {made ? m.key_replace_description() : m.account_key_warning()}
        </AppText>
        <ConfirmReader>
          {made ? (
            <ReplaceKeyView made={made} onDone={() => setMade(undefined)} />
          ) : (
            <RevealedKey onReplace={() => setMade(makeKey(server ?? undefined))} />
          )}
        </ConfirmReader>
      </ScrollView>
    </StackScreen>
  );
}

function RevealedKey({ onReplace }: { onReplace: () => void }) {
  const theme = useTheme();
  const { data, isPending, isError } = useAccountKey();

  if (isPending) {
    return (
      <View style={{ paddingVertical: 24, alignItems: "center" }}>
        <ActivityIndicator color={theme.muted} />
      </View>
    );
  }
  if (isError || !data) {
    return <Notice>{m.account_key_read_failed()}</Notice>;
  }

  return (
    <View style={{ gap: 20 }}>
      <KeyView text={data} />
      <Button variant="secondary" icon="key" onPress={onReplace}>
        {m.key_replace()}
      </Button>
    </View>
  );
}

function ReplaceKeyView({ made, onDone }: { made: NewKey; onDone: () => void }) {
  const queryClient = useQueryClient();
  const replace = useReplaceAccountKey();

  return (
    <View style={{ gap: 12 }}>
      <KeepKey
        text={made.text}
        submit={m.key_replace()}
        pending={replace.isPending}
        failure={
          replace.error ? { title: m.key_replace_failed(), error: replace.error } : undefined
        }
        onSubmit={() => {
          void replace.mutateAsync(made.signIn).then(
            () => {
              void queryClient.invalidateQueries({ queryKey: zenmoneyKeys.accountKey() });
              onDone();
              showToast({ title: m.key_replaced(), tone: "success" });
            },
            () => {},
          );
        }}
      />
      <Button small variant="quiet" disabled={replace.isPending} onPress={onDone}>
        {m.cancel()}
      </Button>
    </View>
  );
}
