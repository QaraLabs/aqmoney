import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";

import { sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { useBiometrics, useConfirmReader } from "@aqmoney/core/shared/lock/use-lock.ts";

import { Button } from "#/components/button.tsx";
import { SecretField } from "#/components/field.tsx";
import { Notice } from "#/components/notice.tsx";
import { AppText } from "#/components/text.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { biometryIcon } from "#/lock/lock-screen.tsx";
import { biometricUnlockLabel } from "#/platform/biometrics.ts";

/**
 * Asks who is there before it shows `children`: for what someone who found the app open must not see or do. It asks
 * again once the reader left the app.
 */
export function ConfirmReader({ note, children }: { note?: string; children: React.ReactNode }) {
  const confirm = useConfirmReader();
  const biometrics = useBiometrics();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const askedBio = useRef(false);

  const { available = false, on = false, alone = false } = biometrics.data ?? {};
  const canBio = available && on;
  const showBio = alone || canBio;
  const busy = confirm.isPending;
  const checkingPassword = confirm.isPending && confirm.variables !== undefined;
  const checkingBio = confirm.isPending && confirm.variables === undefined;
  const confirmAsync = confirm.mutateAsync;
  const resetConfirm = confirm.reset;

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      // Not when it is "inactive": the system's own prompt for a face does that.
      if (state === "background") {
        resetConfirm();
        setPassword("");
        setError(undefined);
        askedBio.current = false;
      }
    });
    return () => subscription.remove();
  }, [resetConfirm]);

  const tryBiometrics = useCallback(() => {
    if (busy) {
      return;
    }
    setError(undefined);
    void confirmAsync(undefined).then(
      (ok) => {
        if (ok) {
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
  }, [busy, confirmAsync]);

  useEffect(() => {
    if (!confirm.data && canBio && !askedBio.current && AppState.currentState === "active") {
      askedBio.current = true;
      tryBiometrics();
    }
  }, [confirm.data, canBio, tryBiometrics]);

  if (confirm.data) {
    return children;
  }

  // known in a moment; avoid flashing a password field when biometrics alone opens the app
  if (biometrics.isPending) {
    return null;
  }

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
    void confirm.mutateAsync(password).then(
      (ok) => {
        if (ok) {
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

  return (
    <View style={{ gap: 16 }}>
      {note && <AppText tone="muted">{note}</AppText>}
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
          autoFocus={!canBio}
          returnKeyType="go"
          onSubmitEditing={submitPassword}
        />
      )}
      {alone && error && (
        <AppText size="label" tone="negative" center>
          {error}
        </AppText>
      )}
      {confirm.error && <Notice>{sessionErrorMessage(confirm.error)}</Notice>}
      <View style={{ gap: 10 }}>
        {!alone && (
          <Button busy={checkingPassword} disabled={busy} onPress={submitPassword}>
            {checkingPassword ? m.lock_unlocking() : m.lock_new_submit()}
          </Button>
        )}
        {showBio && (
          <Button
            variant={alone ? "primary" : "secondary"}
            icon={biometryIcon()}
            busy={checkingBio}
            disabled={busy}
            onPress={tryBiometrics}
          >
            {biometricUnlockLabel()}
          </Button>
        )}
      </View>
    </View>
  );
}
