import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { passwordProblem } from "@aqmoney/core/shared/lock/device-lock.ts";
import { useBiometrics, useProtect } from "@aqmoney/core/shared/lock/use-lock.ts";

import { Button } from "#/components/button.tsx";
import { SecretField } from "#/components/field.tsx";
import { Group } from "#/components/group.tsx";
import { Logo } from "#/components/logo.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { SETTING_INSET, SwitchRow } from "#/components/setting-row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { biometricAlsoLabel } from "#/platform/biometrics.ts";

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

/** First-time password setup, after a sign-in or on upgrade from a version without a lock. */
export function ProtectScreen() {
  useLocale();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const protect = useProtect();
  const biometrics = useBiometrics();
  const [password, setPassword] = useState("");
  const [asked, setAsked] = useState(false);
  const [withBiometrics, setWithBiometrics] = useState(true);

  const canBio = Boolean(biometrics.data?.available);
  const error = passwordError(password, asked);
  const icon = biometryIcon();

  const submit = () => {
    setAsked(true);
    if (passwordProblem(password) !== undefined || protect.isPending) {
      if (!protect.isPending) {
        refused();
      }
      return;
    }
    void protect
      .mutateAsync({ password, biometrics: canBio && withBiometrics })
      .then((biometricsOk) => {
        succeeded();
        if (!biometricsOk) {
          showToast({ title: m.lock_also_failed(), tone: "error" });
        }
      })
      .catch(() => {
        refused();
      });
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{
          gap: 20,
          paddingTop: insets.top + 32,
          paddingBottom: Math.max(insets.bottom, 24),
        }}
      >
        <View style={{ gap: 10, paddingHorizontal: GUTTER }}>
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
        <View style={{ paddingHorizontal: GUTTER }}>
          <SecretField
            label={m.lock_new_password()}
            show={m.lock_password_show()}
            hide={m.lock_password_hide()}
            value={password}
            onChangeText={setPassword}
            editable={!protect.isPending}
            error={error}
            returnKeyType="go"
            onSubmitEditing={submit}
          >
            <AppText size="label" tone="muted">
              {m.lock_new_help()}
            </AppText>
          </SecretField>
        </View>
        {canBio && (
          <Group note={m.lock_also_description()} inset={icon ? SETTING_INSET : undefined}>
            <SwitchRow
              icon={icon}
              label={biometricAlsoLabel()}
              value={withBiometrics}
              disabled={protect.isPending}
              onChange={setWithBiometrics}
            />
          </Group>
        )}
        {protect.isError && (
          <View style={{ paddingHorizontal: GUTTER }}>
            <Notice title={m.lock_new_failed()}>{m.auth_error_storage()}</Notice>
          </View>
        )}
        <View style={{ paddingHorizontal: GUTTER }}>
          <Button busy={protect.isPending} onPress={submit}>
            {m.lock_new_submit()}
          </Button>
        </View>
      </ScrollView>
    </View>
  );
}
