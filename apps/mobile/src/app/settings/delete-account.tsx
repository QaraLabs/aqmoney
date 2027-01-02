import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { useDeleteAccount, useIsOwner } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { AppText } from "#/components/text.tsx";
import { useLocale } from "#/lib/use-locale.ts";
import { resetView } from "#/lib/view.ts";
import { ConfirmReader } from "#/lock/confirm-reader.tsx";

// Deletes an AqMoney account for good, from its server and from this device. A member of a shared one leaves it
// instead: the account is its owner's.
export default function DeleteAccountScreen() {
  useLocale();
  const insets = useSafeAreaInsets();
  const owner = useIsOwner();
  return (
    <StackScreen title={owner ? m.account_delete_title() : m.account_leave_title()}>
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
          {owner ? m.account_delete_description() : m.account_leave_description()}
        </AppText>
        <ConfirmReader>
          <ConfirmDelete owner={owner} />
        </ConfirmReader>
      </ScrollView>
    </StackScreen>
  );
}

function ConfirmDelete({ owner }: { owner: boolean }) {
  const remove = useDeleteAccount();
  const label = owner ? m.account_delete() : m.account_leave();
  return (
    <View style={{ gap: 16 }}>
      {remove.error && (
        <Notice title={m.account_delete_failed()}>{aqmoneyErrorMessage(remove.error)}</Notice>
      )}
      <Button
        variant="destructive"
        icon="trash"
        busy={remove.isPending}
        disabled={remove.isPending}
        onPress={() => void remove.mutateAsync().then(resetView, () => {})}
      >
        {label}
      </Button>
    </View>
  );
}
