import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { passwordProblem } from "@aqmoney/core/shared/lock/device-lock.ts";
import { useBiometrics, useProtect } from "@aqmoney/core/shared/lock/use-lock.ts";

import { Button } from "#/components/button.tsx";
import { SecretField } from "#/components/field.tsx";
import { Logo } from "#/components/logo.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { AppText } from "#/components/text.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { biometricProtectLabel, biometricProtectTitle } from "#/platform/biometrics.ts";

import { biometryIcon } from "./lock-screen.tsx";

export function passwordError(password: string, asked: boolean): string | undefined {
  if (!asked) {
    return undefined;
  }
  if (password === "") {
    return m.lock_password_required();
  }
  const problem = passwordProblem(password);
  if (problem === "short") {
    return m.lock_new_short();
  }
  if (problem === "digits") {
    return m.lock_new_digits();
  }
  return undefined;
}

/**
 * First-time lock setup, after a sign-in or on upgrade from a version without a lock: a face or a finger where the
 * phone has one, or a password. The app does not open before.
 */
export function ProtectScreen() {
  useLocale();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const biometrics = useBiometrics();
  const [byPassword, setByPassword] = useState(false);

  // known in a moment
  if (biometrics.isPending) {
    return <View style={{ flex: 1, backgroundColor: theme.background }} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{
          gap: 20,
          paddingHorizontal: GUTTER,
          paddingTop: insets.top + 32,
          paddingBottom: Math.max(insets.bottom, 24),
        }}
      >
        {biometrics.data?.available && !byPassword ? (
          <ByFace onPassword={() => setByPassword(true)} />
        ) : (
          <ByPassword />
        )}
      </ScrollView>
    </View>
  );
}

function ByFace({ onPassword }: { onPassword: () => void }) {
  const protect = useProtect();
  const icon = biometryIcon();
  const failed = protect.isError || protect.data === false;

  const turnOn = () => {
    if (protect.isPending) {
      return;
    }
    void protect.mutateAsync({ biometrics: true }).then(
      (ok) => (ok ? succeeded() : refused()),
      () => refused(),
    );
  };

  return (
    <>
      <View style={{ gap: 10 }}>
        <Logo size={48} />
        <AppText
          size="screen"
          accessibilityRole="header"
          style={{ fontSize: 28, lineHeight: 34, paddingTop: 6 }}
        >
          {biometricProtectTitle()}
        </AppText>
        <AppText tone="muted">{m.protect_description_here()}</AppText>
      </View>
      {failed && <Notice>{m.protect_failed()}</Notice>}
      <View style={{ gap: 10 }}>
        <Button icon={icon} busy={protect.isPending} onPress={turnOn}>
          {biometricProtectLabel()}
        </Button>
        <View style={{ alignItems: "center" }}>
          <Button small variant="quiet" disabled={protect.isPending} onPress={onPassword}>
            {m.protect_with_password()}
          </Button>
        </View>
      </View>
    </>
  );
}

function ByPassword() {
  const protect = useProtect();
  const [password, setPassword] = useState("");
  const [asked, setAsked] = useState(false);

  const error = passwordError(password, asked);

  const submit = () => {
    setAsked(true);
    if (passwordProblem(password) !== undefined || protect.isPending) {
      if (!protect.isPending) {
        refused();
      }
      return;
    }
    void protect.mutateAsync({ password, biometrics: false }).then(succeeded, () => {
      refused();
    });
  };

  return (
    <>
      <View style={{ gap: 10 }}>
        <Logo size={48} />
        <AppText
          size="screen"
          accessibilityRole="header"
          style={{ fontSize: 28, lineHeight: 34, paddingTop: 6 }}
        >
          {m.lock_new_title()}
        </AppText>
        <AppText tone="muted">{m.lock_new_description()}</AppText>
      </View>
      <SecretField
        label={m.lock_new_password()}
        show={m.lock_password_show()}
        hide={m.lock_password_hide()}
        value={password}
        onChangeText={setPassword}
        editable={!protect.isPending}
        error={error}
        autoFocus
        returnKeyType="go"
        onSubmitEditing={submit}
      >
        <AppText size="label" tone="muted">
          {m.lock_new_help()}
        </AppText>
      </SecretField>
      {protect.isError && <Notice title={m.lock_new_failed()}>{m.auth_error_storage()}</Notice>}
      <Button busy={protect.isPending} onPress={submit}>
        {m.lock_new_submit()}
      </Button>
    </>
  );
}
