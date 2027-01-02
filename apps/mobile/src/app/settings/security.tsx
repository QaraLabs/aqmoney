import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { ActivityIndicator, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LOCK_AFTER, lockAfter } from "@aqmoney/core/lib/device-preferences.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { passwordProblem } from "@aqmoney/core/shared/lock/device-lock.ts";
import {
  useBiometrics,
  useChangePassword,
  useLockNow,
  useSetBiometrics,
} from "@aqmoney/core/shared/lock/use-lock.ts";

import { Button } from "#/components/button.tsx";
import { SecretField } from "#/components/field.tsx";
import { Group } from "#/components/group.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { MenuRow, SETTING_INSET, SettingRow, SwitchRow } from "#/components/setting-row.tsx";
import { PickerSheet } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { clearToast, showToast } from "#/components/toast.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { biometryIcon } from "#/lock/lock-screen.tsx";
import { passwordError } from "#/lock/protect-screen.tsx";
import { biometricAlsoLabel } from "#/platform/biometrics.ts";

const idleLabel = (minutes: (typeof LOCK_AFTER)[number]) =>
  minutes === 60 ? m.lock_hour() : m.lock_minutes({ count: minutes });

export default function Security() {
  useLocale();
  const insets = useSafeAreaInsets();
  const minutes = useSelector(lockAfter.atom);
  const biometrics = useBiometrics();
  const setBiometrics = useSetBiometrics();
  const lockNow = useLockNow();
  const [changing, setChanging] = useState(false);

  const showBiometrics = Boolean(biometrics.data?.available || biometrics.data?.on);
  const bioIcon = biometryIcon();

  return (
    <StackScreen title={m.settings_security()}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ gap: 28, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
      >
        <Group note={m.lock_after_description()} inset={SETTING_INSET}>
          <MenuRow
            icon="lock-closed"
            label={m.lock_after()}
            value={String(minutes)}
            options={LOCK_AFTER.map((option) => ({
              value: String(option),
              label: idleLabel(option),
            }))}
            onChange={(next) => {
              const matched = LOCK_AFTER.find((option) => String(option) === next);
              if (matched !== undefined) {
                lockAfter.set(matched);
              }
            }}
          />
        </Group>

        {showBiometrics && (
          <Group note={m.lock_also_description()} inset={bioIcon ? SETTING_INSET : undefined}>
            <SwitchRow
              icon={bioIcon}
              label={biometricAlsoLabel()}
              value={biometrics.data?.on ?? false}
              disabled={setBiometrics.isPending}
              onChange={(on) =>
                void setBiometrics.mutateAsync(on).catch(() => {
                  refused();
                  showToast({ title: m.lock_also_failed(), tone: "error" });
                })
              }
            />
          </Group>
        )}

        <Group inset={SETTING_INSET}>
          <SettingRow icon="key" label={m.lock_change()} onPress={() => setChanging(true)} />
          <SettingRow
            icon="lock-closed"
            label={m.lock_now()}
            disabled={lockNow.isPending}
            end={lockNow.isPending ? <ActivityIndicator size="small" /> : null}
            onPress={() => {
              clearToast();
              lockNow.mutate();
            }}
          />
        </Group>
      </ScrollView>

      <PickerSheet open={changing} title={m.lock_change()} onClose={() => setChanging(false)}>
        {changing && <ChangePasswordForm onDone={() => setChanging(false)} />}
      </PickerSheet>
    </StackScreen>
  );
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const change = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [asked, setAsked] = useState(false);
  const [wrongCurrent, setWrongCurrent] = useState(false);

  const currentError = wrongCurrent
    ? m.lock_wrong()
    : asked && current === ""
      ? m.lock_password_required()
      : undefined;
  const nextError = passwordError(next, asked);

  const submit = () => {
    setAsked(true);
    setWrongCurrent(false);
    if (current === "" || passwordProblem(next) !== undefined || change.isPending) {
      if (!change.isPending) {
        refused();
      }
      return;
    }
    void change
      .mutateAsync({ current, next })
      .then((changed) => {
        if (changed) {
          succeeded();
          onDone();
          showToast({ title: m.lock_changed(), tone: "success" });
        } else {
          refused();
          setWrongCurrent(true);
        }
      })
      .catch(() => {
        refused();
      });
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{
        gap: 16,
        paddingHorizontal: GUTTER,
        paddingTop: 4,
        paddingBottom: 40,
      }}
    >
      <SecretField
        label={m.lock_current()}
        show={m.lock_password_show()}
        hide={m.lock_password_hide()}
        value={current}
        onChangeText={(value) => {
          setCurrent(value);
          if (wrongCurrent) {
            setWrongCurrent(false);
          }
        }}
        editable={!change.isPending}
        error={currentError}
        autoFocus
        returnKeyType="next"
      />
      <SecretField
        label={m.lock_new_password()}
        show={m.lock_password_show()}
        hide={m.lock_password_hide()}
        value={next}
        onChangeText={setNext}
        editable={!change.isPending}
        error={nextError}
        returnKeyType="go"
        onSubmitEditing={submit}
      >
        <AppText size="label" tone="muted">
          {m.lock_new_help()}
        </AppText>
      </SecretField>
      {change.isError && <Notice title={m.lock_new_failed()}>{m.auth_error_storage()}</Notice>}
      <Button busy={change.isPending} onPress={submit}>
        {m.lock_change()}
      </Button>
    </ScrollView>
  );
}
