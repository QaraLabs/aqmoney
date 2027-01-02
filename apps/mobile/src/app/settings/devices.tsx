import { useMutation } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { readSignIn } from "@aqmoney/core/connect/account-key.ts";
import type { NewKey } from "@aqmoney/core/connect/account-key.ts";
import { ownServer, syncGroupsOff } from "@aqmoney/core/lib/device-preferences.ts";
import {
  AQMONEY_SERVER,
  parseServerAddress,
  reachServer,
} from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import {
  useAccountKey,
  useBackend,
  useConnectServer,
  useKeepToken,
  useMakeAccount,
  useMirror,
  useSavedSetup,
  useStopSync,
  useSyncServer,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { SETTING_GROUPS } from "@aqmoney/core/shared/settings-sync/settings.ts";
import type { SettingGroup } from "@aqmoney/core/shared/settings-sync/settings.ts";

import { Button } from "#/components/button.tsx";
import { Field } from "#/components/field.tsx";
import { Group } from "#/components/group.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { SETTING_INSET, SettingRow, SwitchRow } from "#/components/setting-row.tsx";
import { PickerSheet } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { AccountKeyField } from "#/connect/account-key-field.tsx";
import { serverErrorMessage } from "#/connect/account-sign-in.tsx";
import { KeepKey } from "#/connect/keep-key.tsx";
import { KeyView } from "#/connect/key-view.tsx";
import { refused } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { ConfirmReader } from "#/lock/confirm-reader.tsx";

// What follows the reader to their other devices. An AqMoney account keeps it itself; a ZenMoney session connects to
// an AqMoney account with its key.
export default function Devices() {
  useLocale();
  const insets = useSafeAreaInsets();
  const server = useSyncServer();
  return (
    <StackScreen title={m.setup_title()}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ gap: 24, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
      >
        <AppText size="label" tone="muted" style={{ paddingHorizontal: GUTTER * 2 }}>
          {server ? m.setup_connected({ server: new URL(server).host }) : m.setup_description()}
        </AppText>
        {server ? <Choices /> : <ConnectServer />}
      </ScrollView>
    </StackScreen>
  );
}

const groupText: Record<SettingGroup, { title: () => string; description: () => string }> = {
  appearance: {
    title: m.setup_group_appearance,
    description: m.setup_group_appearance_description,
  },
  entry: { title: m.setup_group_entry, description: m.setup_group_entry_description },
  accounts: { title: m.setup_group_accounts, description: m.setup_group_accounts_description },
  layout: { title: m.setup_group_layout, description: m.setup_group_layout_description },
  labs: { title: m.settings_labs, description: m.setup_group_labs_description },
};

function Choices() {
  const off = useSelector(syncGroupsOff.atom);
  const zenmoney = useBackend() === "zenmoney";
  const mirror = useMirror();
  const saved = useSavedSetup();
  const keep = useKeepToken();
  const stop = useStopSync();
  const [showingKey, setShowingKey] = useState(false);
  // an AqMoney account has a ZenMoney token only while it also writes there; a saved one can always be deleted
  const noToken = !zenmoney && !mirror.enabled && !saved.data;

  const askErase = () =>
    Alert.alert(m.setup_erase_title(), m.setup_erase_description(), [
      { text: m.cancel(), style: "cancel" },
      {
        text: m.setup_erase(),
        style: "destructive",
        onPress: () =>
          stop.mutate(true, {
            onError: () => showToast({ title: m.setup_failed(), tone: "error" }),
          }),
      },
    ]);

  return (
    <>
      {saved.isError && (
        <View style={{ paddingHorizontal: GUTTER }}>
          <Notice>{m.setup_failed()}</Notice>
        </View>
      )}
      <Group title={m.setup_what()}>
        {SETTING_GROUPS.map((group) => (
          <SwitchRow
            key={group}
            label={groupText[group].title()}
            detail={groupText[group].description()}
            value={!off.includes(group)}
            onChange={(on) =>
              syncGroupsOff.set(on ? off.filter((each) => each !== group) : [...off, group])
            }
          />
        ))}
      </Group>
      <Group note={noToken ? m.setup_token_needs_mirror() : m.setup_token_description()}>
        <SwitchRow
          label={m.setup_token()}
          value={!!saved.data}
          disabled={noToken || !saved.isSuccess || keep.isPending}
          onChange={(on) =>
            void keep
              .mutateAsync(on)
              .catch(() => showToast({ title: m.setup_failed(), tone: "error" }))
          }
        />
      </Group>
      {zenmoney && (
        <>
          <Group inset={SETTING_INSET}>
            <SettingRow
              icon="key"
              label={m.account_key_show()}
              onPress={() => setShowingKey(true)}
            />
            <SettingRow
              icon="log-out"
              label={m.setup_disconnect()}
              disabled={stop.isPending}
              end={
                stop.isPending && stop.variables === false ? (
                  <ActivityIndicator size="small" />
                ) : null
              }
              onPress={() => stop.mutate(false)}
            />
            <SettingRow
              icon="trash"
              label={m.setup_erase()}
              tone="negative"
              disabled={stop.isPending}
              end={
                stop.isPending && stop.variables === true ? (
                  <ActivityIndicator size="small" />
                ) : null
              }
              onPress={askErase}
            />
          </Group>
          <PickerSheet
            open={showingKey}
            title={m.account_key()}
            onClose={() => setShowingKey(false)}
          >
            {showingKey && (
              <ScrollView
                contentInsetAdjustmentBehavior="automatic"
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                  gap: 16,
                  paddingHorizontal: GUTTER,
                  paddingTop: 4,
                  paddingBottom: 40,
                }}
              >
                <AppText tone="muted">{m.account_key_warning()}</AppText>
                <ConfirmReader>
                  <StoredSyncKey />
                </ConfirmReader>
              </ScrollView>
            )}
          </PickerSheet>
        </>
      )}
    </>
  );
}

function StoredSyncKey() {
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
  return <KeyView text={data} />;
}

function ConnectServer() {
  const saved = useSelector(ownServer.atom);
  const [serverText, setServerText] = useState(saved);
  const [key, setKey] = useState("");
  const [askedKey, setAskedKey] = useState(false);
  const [made, setMade] = useState<NewKey>();
  const connectServer = useConnectServer();
  const make = useMakeAccount();

  const serverInvalid = serverText.trim() !== "" && !parseServerAddress(serverText);
  const defaultServer = parseServerAddress(serverText) ?? AQMONEY_SERVER;
  const keyInvalid = askedKey && !readSignIn(key, defaultServer);

  const useExisting = useMutation({
    mutationFn: async ({ rawKey, server }: { rawKey: string; server: string }) => {
      const signIn = readSignIn(rawKey, server);
      if (!signIn) {
        return;
      }
      await reachServer(signIn.server);
      await connectServer.mutateAsync({ server: signIn.server, key: signIn.token });
    },
  });

  const createNew = useMutation({
    mutationFn: async (server: string) => {
      await reachServer(server);
      setMade(await make.mutateAsync(server));
    },
  });

  const busy = useExisting.isPending || createNew.isPending;
  const error = useExisting.error ?? createNew.error;

  const submitExisting = (overrideKey?: string) => {
    const rawKey = overrideKey ?? key;
    setAskedKey(true);
    createNew.reset();
    if (serverInvalid && !rawKey.includes("@")) {
      refused();
      return;
    }
    if (!readSignIn(rawKey, defaultServer)) {
      refused();
      return;
    }
    if (!busy) {
      useExisting.mutate({ rawKey, server: defaultServer });
    }
  };

  const startNew = () => {
    useExisting.reset();
    if (serverInvalid) {
      refused();
      return;
    }
    if (!busy) {
      createNew.mutate(defaultServer);
    }
  };

  return (
    <View style={{ gap: 16, paddingHorizontal: GUTTER, paddingTop: 4 }}>
      <Field
        label={m.setup_server_label()}
        placeholder="api.aqmoney.app"
        keyboardType="url"
        textContentType="URL"
        value={serverText}
        onChangeText={setServerText}
        editable={!busy}
        error={serverInvalid ? m.connect_server_invalid() : undefined}
        returnKeyType="next"
      >
        <AppText size="label" tone="muted">
          {m.setup_server_help()}
        </AppText>
      </Field>
      <AccountKeyField
        value={key}
        onChange={setKey}
        disabled={busy}
        error={keyInvalid ? m.account_key_invalid() : undefined}
        help={m.setup_key_help()}
        onSubmit={() => submitExisting()}
        onScanned={(scanned) => submitExisting(scanned)}
      />
      {error && <Notice title={m.connect_failed()}>{serverErrorMessage(error)}</Notice>}
      <View style={{ gap: 10 }}>
        <Button busy={useExisting.isPending} disabled={busy} onPress={() => submitExisting()}>
          {m.setup_connect()}
        </Button>
        <Button variant="secondary" busy={createNew.isPending} disabled={busy} onPress={startNew}>
          {m.setup_connect_new()}
        </Button>
      </View>
      <PickerSheet
        open={made !== undefined}
        title={m.key_title()}
        onClose={() => setMade(undefined)}
      >
        {made && (
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              gap: 16,
              paddingHorizontal: GUTTER,
              paddingTop: 4,
              paddingBottom: 40,
            }}
          >
            <AppText tone="muted">{m.key_description()}</AppText>
            <KeepKey
              text={made.text}
              submit={m.lock_new_submit()}
              pending={connectServer.isPending}
              failure={
                connectServer.error
                  ? { title: m.connect_failed(), error: connectServer.error }
                  : undefined
              }
              onSubmit={() => {
                void connectServer
                  .mutateAsync({ server: made.signIn.server, key: made.signIn.token })
                  .then(
                    () => setMade(undefined),
                    () => {},
                  );
              }}
            />
          </ScrollView>
        )}
      </PickerSheet>
    </View>
  );
}
