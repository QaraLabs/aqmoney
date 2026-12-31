import { useMutation } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { connectForSync, linkOf } from "@aqmoney/core/connect/server-link.ts";
import { ownServer, syncGroupsOff } from "@aqmoney/core/lib/device-preferences.ts";
import {
  parseServerAddress,
  serverAnswers,
} from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import {
  useBackend,
  useKeepToken,
  useMirror,
  useReopenSession,
  useSavedSetup,
  useStopSync,
  useSyncServer,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { SETTING_GROUPS } from "@aqmoney/core/shared/settings-sync/settings.ts";
import type { SettingGroup } from "@aqmoney/core/shared/settings-sync/settings.ts";

import { Button } from "#/components/button.tsx";
import { Field } from "#/components/field.tsx";
import { Notice } from "#/components/notice.tsx";
import { Group } from "#/components/group.tsx";
import { GUTTER, PressRow } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { SwitchRow } from "#/components/setting-row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { signInOnServer } from "#/connect/server-page.ts";
import type { ServerPage } from "#/connect/server-page.ts";
import { useLocale } from "#/lib/use-locale.ts";

// What follows the reader to their other devices. An AqMoney account syncs with its own server; a ZenMoney session
// first signs in to one, on the server's own page.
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
  // an AqMoney account has a ZenMoney token only while it also writes there; a saved one can always be deleted
  const noToken = !zenmoney && !mirror.enabled && !saved.data;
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
        <Group>
          <PressRow disabled={stop.isPending} onPress={() => stop.mutate()}>
            <AppText tone="negative">{m.setup_disconnect()}</AppText>
          </PressRow>
        </Group>
      )}
    </>
  );
}

function ConnectServer() {
  const saved = useSelector(ownServer.atom);
  const [text, setText] = useState(saved);
  const reopen = useReopenSession();
  const server = parseServerAddress(text);
  const invalid = text.trim() !== "" && !server;
  const go = useMutation({
    mutationFn: async (page: ServerPage) => {
      if (server) {
        if (!(await serverAnswers(server))) {
          throw new TypeError("The server did not answer");
        }
        ownServer.set(server);
      }
      const answer = await signInOnServer({ page, server });
      if (answer) {
        await connectForSync(linkOf(answer.signIn));
        // the same ZenMoney sign-in, now with the server beside it
        await reopen();
      }
    },
  });
  const button = (page: ServerPage) => ({
    busy: go.isPending && go.variables === page,
    disabled: invalid || go.isPending,
    onPress: () => go.mutate(page),
  });
  return (
    <View style={{ gap: 16, paddingHorizontal: GUTTER, paddingTop: 8 }}>
      <Field
        label={m.setup_server_label()}
        placeholder="api.aqmoney.app"
        keyboardType="url"
        textContentType="URL"
        value={text}
        onChangeText={setText}
        editable={!go.isPending}
        error={invalid ? m.connect_server_invalid() : undefined}
      >
        <AppText size="label" tone="muted">
          {m.setup_server_help()}
        </AppText>
      </Field>
      {go.error && <Notice title={m.connect_failed()}>{aqmoneyErrorMessage(go.error)}</Notice>}
      <View style={{ gap: 10 }}>
        <Button {...button("login")}>{m.setup_connect()}</Button>
        <Button variant="secondary" {...button("create")}>
          {m.setup_connect_new()}
        </Button>
      </View>
    </View>
  );
}
