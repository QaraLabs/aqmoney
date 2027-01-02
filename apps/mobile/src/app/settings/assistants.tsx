import { setStringAsync } from "expo-clipboard";
import { openBrowserAsync } from "expo-web-browser";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ASSISTANTS_GUIDE, assistantsAddress } from "@aqmoney/core/connect/assistants.ts";
import { useAccountKey, useSyncServer } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Group } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { SettingRow } from "#/components/setting-row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { ConfirmReader } from "#/lock/confirm-reader.tsx";

// Settings → Account → AI assistants: what an assistant is given to open the account with, which is the server's address
// for it and the account key. Asks who is there first.
export default function AssistantsScreen() {
  useLocale();
  const insets = useSafeAreaInsets();
  return (
    <StackScreen title={m.assistants_title()}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ gap: 20, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
      >
        <AppText tone="muted" style={{ paddingHorizontal: GUTTER }}>
          {m.assistants_description()}
        </AppText>
        <View style={{ paddingHorizontal: GUTTER }}>
          <ConfirmReader>
            <Connection />
          </ConfirmReader>
        </View>
      </ScrollView>
    </StackScreen>
  );
}

function Connection() {
  const theme = useTheme();
  const server = useSyncServer();
  const { data: key, isError } = useAccountKey();
  if (isError || key === null) {
    return <Notice>{m.account_key_read_failed()}</Notice>;
  }
  if (!server || key === undefined) {
    return <ActivityIndicator color={theme.muted} />;
  }
  return (
    <View style={{ gap: 20 }}>
      <AppText tone="muted">{m.assistants_steps()}</AppText>
      {/* a group has the screen's edges for its own */}
      <View style={{ marginHorizontal: -GUTTER }}>
        <Group>
          <Given label={m.assistants_address()} text={assistantsAddress(server)} />
          <Given label={m.account_key()} text={key} />
        </Group>
      </View>
      <View style={{ alignItems: "center" }}>
        <Button small variant="quiet" onPress={() => void openBrowserAsync(ASSISTANTS_GUIDE)}>
          {m.assistants_more()}
        </Button>
      </View>
    </View>
  );
}

/** Copied with a tap. */
function Given({ label, text }: { label: string; text: string }) {
  const theme = useTheme();
  const copy = () =>
    void setStringAsync(text).then(
      () => {
        succeeded();
        showToast({ title: m.token_copied(), tone: "success" });
      },
      () => showToast({ title: m.assistants_copy_failed(), tone: "error" }),
    );
  return (
    <SettingRow
      label={label}
      detail={text}
      end={<Icon name="copy" size={19} color={theme.muted} />}
      onPress={copy}
    />
  );
}
