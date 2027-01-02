import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useSignOut } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { useBiometrics, useUnlock, useUnsent } from "@aqmoney/core/shared/lock/use-lock.ts";

import { Button } from "#/components/button.tsx";
import { SecretField } from "#/components/field.tsx";
import type { IconName } from "#/components/icon.tsx";
import { Logo } from "#/components/logo.tsx";
import { GUTTER } from "#/components/row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { resetView } from "#/lib/view.ts";
import { biometricUnlockLabel, biometryType } from "#/platform/biometrics.ts";

export function biometryIcon(): IconName | undefined {
  const kind = biometryType();
  if (kind === "faceID") {
    return "faceid";
  }
  if (kind === "touchID") {
    return "touchid";
  }
  return undefined;
}

/**
 * Shown at a cold start while the device is locked, and inside the lock overlay after an idle timeout or "Lock now".
 * Asks for Face ID / Touch ID once automatically when active and enrolled; a wrong password or failed scan keeps the
 * screen in place and asks for the password.
 */
export function LockScreen({
  ready = true,
  active = true,
}: {
  /** False for the few milliseconds while an idle lock is finishing `session.lock()`. */
  ready?: boolean;
  /** False while the app is inactive or in the background, so biometrics never prompts off screen. */
  active?: boolean;
}) {
  useLocale();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const unlock = useUnlock();
  const biometrics = useBiometrics();
  const unsent = useUnsent();
  const signOut = useSignOut();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const askedBio = useRef(false);

  const { available = false, on = false, alone = false } = biometrics.data ?? {};
  const canBio = available && on;
  const showBio = alone || canBio;
  const busy = !ready || unlock.isPending || signOut.isPending;
  const unlockingPassword = unlock.isPending && unlock.variables !== undefined;
  const unlockingBio = unlock.isPending && unlock.variables === undefined;

  const unlockAsync = unlock.mutateAsync;

  const tryBiometrics = useCallback(() => {
    if (busy) {
      return;
    }
    setError(undefined);
    void unlockAsync(undefined).then(
      (opened) => {
        if (opened) {
          succeeded();
        } else {
          refused();
          setError(m.lock_with_failed());
        }
      },
      () => {
        refused();
        setError(m.lock_with_failed());
      },
    );
  }, [busy, unlockAsync]);

  useEffect(() => {
    if (ready && active && canBio && !askedBio.current) {
      askedBio.current = true;
      tryBiometrics();
    }
  }, [ready, active, canBio, tryBiometrics]);

  const submitPassword = () => {
    if (busy) {
      return;
    }
    if (password === "") {
      refused();
      setError(m.lock_password_required());
      return;
    }
    setError(undefined);
    void unlock.mutateAsync(password).then(
      (opened) => {
        if (opened) {
          setPassword("");
          succeeded();
        } else {
          refused();
          setError(m.lock_wrong());
        }
      },
      () => {
        refused();
        setError(m.lock_wrong());
      },
    );
  };

  const erase = () =>
    void signOut.mutateAsync().then(resetView, () =>
      showToast({
        title: m.sign_out_failed(),
        description: m.auth_error_storage(),
        tone: "error",
      }),
    );

  const askForgot = () => {
    const count = unsent.data ?? 0;
    Alert.alert(
      m.lock_forgot_title(),
      [m.lock_forgot_description(), count > 0 && m.sign_out_unsent({ count })]
        .filter(Boolean)
        .join("\n\n"),
      [
        { text: m.cancel(), style: "cancel" },
        { text: m.lock_erase(), style: "destructive", onPress: erase },
      ],
    );
  };

  // known in a moment; avoid flashing a password field when biometrics alone opens the app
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
          flexGrow: 1,
          justifyContent: "center",
          gap: 20,
          paddingHorizontal: GUTTER,
          paddingTop: insets.top + 24,
          paddingBottom: Math.max(insets.bottom, 24),
        }}
      >
        <View style={{ alignItems: "center", gap: 14, paddingBottom: 8 }}>
          <Logo size={64} />
          <AppText
            size="screen"
            accessibilityRole="header"
            center
            style={{ fontSize: 28, lineHeight: 34 }}
          >
            {m.lock_title()}
          </AppText>
        </View>
        {!alone && (
          <SecretField
            label={m.lock_password()}
            show={m.lock_password_show()}
            hide={m.lock_password_hide()}
            value={password}
            onChangeText={(next) => {
              setPassword(next);
              if (error) {
                setError(undefined);
              }
            }}
            editable={!busy}
            error={error}
            returnKeyType="go"
            onSubmitEditing={submitPassword}
          />
        )}
        {alone && error && (
          <AppText size="label" tone="negative" center>
            {error}
          </AppText>
        )}
        <View style={{ gap: 10 }}>
          {!alone && (
            <Button busy={unlockingPassword} disabled={busy} onPress={submitPassword}>
              {unlockingPassword ? m.lock_unlocking() : m.lock_unlock()}
            </Button>
          )}
          {showBio && (
            <Button
              variant={alone ? "primary" : "secondary"}
              icon={biometryIcon()}
              busy={unlockingBio}
              disabled={busy}
              onPress={tryBiometrics}
            >
              {biometricUnlockLabel()}
            </Button>
          )}
        </View>
        <View style={{ alignItems: "center", paddingTop: 4 }}>
          <Button small variant="quiet" disabled={busy} onPress={askForgot}>
            {m.lock_forgot()}
          </Button>
        </View>
      </ScrollView>
    </View>
  );
}
