import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { aqmoneyErrorMessage, sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { linkOf } from "@aqmoney/core/connect/server-link.ts";
import type { AqMoneySignIn } from "@aqmoney/core/connect/server-link.ts";
import { ownServer } from "@aqmoney/core/lib/device-preferences.ts";
import { setupApi } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { AQMONEY_SERVER } from "@aqmoney/core/shared/api/aqmoney/oauth.ts";
import {
  parseServerAddress,
  serverAnswers,
} from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import {
  startDemo,
  useBackend,
  useEnableMirror,
  useSyncServer,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button, RoundButton } from "#/components/button.tsx";
import { Field } from "#/components/field.tsx";
import { Logo } from "#/components/logo.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { ImportChoice } from "./import-choice.tsx";
import { signInOnServer } from "./server-page.ts";
import type { ServerPage } from "./server-page.ts";
import { TokenField } from "./token-field.tsx";
import { useOpenAccount } from "./use-open-account.ts";
import type { OpenAccount } from "./use-open-account.ts";

type Kept = "zenmoney" | "aqmoney" | "server";

/** What a sign-in on a server still has to ask before the account opens. */
type Question =
  | { kind: "import"; signIn: AqMoneySignIn }
  | { kind: "restore"; signIn: AqMoneySignIn; zenmoneyToken: string };

// Sign in: where the data is kept, then that one's sign-in, then the demo. `onClose` is there when it stands over an
// app whose sign-in has expired. The session that opens takes the screen away.
export function ConnectScreen({ onClose }: { onClose?: () => void }) {
  useLocale();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const connect = useOpenAccount(onClose);
  const enableMirror = useEnableMirror();
  const backend = useBackend();
  const openServer = useSyncServer();
  // over an expired sign-in it starts on the server that account is on
  const [current] = useState(backend === "aqmoney" ? openServer : null);
  const [kept, setKept] = useState<Kept>(
    current && current !== AQMONEY_SERVER ? "server" : (backend ?? "zenmoney"),
  );
  const [question, setQuestion] = useState<Question | null>(null);
  const [demo, setDemo] = useState(false);

  const server = useMutation({
    mutationFn: async ({ page, address }: { page: ServerPage; address?: string }) => {
      if (address) {
        if (!(await serverAnswers(address))) {
          throw new TypeError("The server did not answer");
        }
        ownServer.set(address);
      }
      const answer = await signInOnServer({ page, server: address });
      if (!answer) {
        return;
      }
      const { signIn, created } = answer;
      if (created) {
        setQuestion({ kind: "import", signIn });
        return;
      }
      // an older server, or one out of reach for this call, has nothing to restore
      const setup = await setupApi(signIn.aqmoney.server, { accessToken: signIn.token })
        .read()
        .catch(() => null);
      if (setup?.backend === "zenmoney") {
        setQuestion({ kind: "restore", signIn, zenmoneyToken: setup.zenmoneyToken });
        return;
      }
      await connect.mutateAsync(signIn);
      if (setup) {
        await enableMirror
          .mutateAsync(setup.zenmoneyToken)
          .catch(() => showToast({ title: m.setup_mirror_failed(), tone: "error" }));
      }
    },
  });

  const body = () => {
    if (question?.kind === "import") {
      return <ImportChoice signIn={question.signIn} connect={connect} />;
    }
    if (question?.kind === "restore") {
      const { signIn, zenmoneyToken } = question;
      return (
        <>
          <View style={{ gap: 6 }}>
            <AppText size="screen" accessibilityRole="header">
              {m.setup_restore_title()}
            </AppText>
            <AppText tone="muted">{m.setup_restore_description()}</AppText>
          </View>
          {connect.error && (
            <Notice title={m.connect_failed()}>{sessionErrorMessage(connect.error)}</Notice>
          )}
          <View style={{ gap: 10 }}>
            <Button
              busy={connect.isPending && connect.variables.link !== undefined}
              disabled={connect.isPending}
              onPress={() => connect.mutate({ token: zenmoneyToken, link: linkOf(signIn) })}
            >
              {m.setup_restore_zenmoney()}
            </Button>
            <Button
              variant="secondary"
              busy={connect.isPending && connect.variables.link === undefined}
              disabled={connect.isPending}
              onPress={() => connect.mutate(signIn)}
            >
              {m.setup_restore_aqmoney()}
            </Button>
          </View>
        </>
      );
    }
    return (
      <>
        <AppText size="screen" accessibilityRole="header">
          {m.connect_title()}
        </AppText>
        <Segmented
          label={m.connect_backend_label()}
          value={kept}
          options={[
            { value: "zenmoney", label: m.connect_backend_zenmoney() },
            { value: "aqmoney", label: m.connect_backend_aqmoney() },
            { value: "server", label: m.connect_backend_server() },
          ]}
          onChange={(next) => {
            server.reset();
            connect.reset();
            setKept(next);
          }}
        />
        {kept === "zenmoney" ? (
          <ZenMoneySignIn connect={connect} />
        ) : (
          <ServerSignIn
            key={kept}
            own={kept === "server"}
            address={current === AQMONEY_SERVER ? null : current}
            again={onClose !== undefined}
            pending={server.isPending ? server.variables.page : null}
            opening={connect.isPending}
            error={server.error}
            onGo={(page, address) => server.mutate({ page, ...(address && { address }) })}
          />
        )}
      </>
    );
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.background,
        paddingTop: onClose ? 16 : insets.top,
      }}
    >
      {onClose && (
        <View style={{ alignItems: "flex-start", paddingHorizontal: GUTTER, paddingBottom: 6 }}>
          <RoundButton name="close" label={m.close()} onPress={onClose} />
        </View>
      )}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{
          flexGrow: 1,
          gap: 20,
          paddingHorizontal: GUTTER,
          paddingTop: onClose ? 8 : 56,
          paddingBottom: insets.bottom + 16,
        }}
      >
        {!onClose && <Logo size={44} />}
        {body()}
        {!onClose && question === null && (
          <View style={{ flex: 1, justifyContent: "flex-end", paddingTop: 12 }}>
            <Button
              variant="quiet"
              busy={demo}
              onPress={() => {
                setDemo(true);
                startDemo(queryClient)
                  .catch(() => showToast({ title: m.demo_failed(), tone: "error" }))
                  .finally(() => setDemo(false));
              }}
            >
              {m.connect_demo()}
            </Button>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function ZenMoneySignIn({ connect }: { connect: OpenAccount }) {
  const [token, setToken] = useState("");
  const [asked, setAsked] = useState(false);
  const submit = () => {
    setAsked(true);
    if (token.trim() !== "" && !connect.isPending) {
      connect.mutate({ token: token.trim() });
    }
  };
  return (
    <>
      <TokenField
        value={token}
        onChange={setToken}
        disabled={connect.isPending}
        missing={asked}
        onSubmit={submit}
      />
      {connect.error && (
        <Notice title={m.connect_failed()}>{sessionErrorMessage(connect.error)}</Notice>
      )}
      <Button busy={connect.isPending} onPress={submit}>
        {connect.isPending ? m.connect_submitting() : m.connect_submit()}
      </Button>
    </>
  );
}

/** Sign in and Create account both open the server's own page, so the password is never typed into the app. */
function ServerSignIn({
  own,
  address: known,
  again,
  pending,
  opening,
  error,
  onGo,
}: {
  own: boolean;
  /** The open account's own server, when it is not ours. */
  address: string | null;
  /** Signing in again to an account that is already here, so none is created. */
  again: boolean;
  pending: ServerPage | null;
  /** Signed in, and the account's data is on its way. */
  opening: boolean;
  error: unknown;
  onGo: (page: ServerPage, address?: string) => void;
}) {
  const theme = useTheme();
  const saved = useSelector(ownServer.atom);
  const [text, setText] = useState(known ?? saved);
  const [asked, setAsked] = useState(false);
  const address = parseServerAddress(text);
  const go = (page: ServerPage) => {
    setAsked(true);
    if (!own) {
      onGo(page);
    } else if (address) {
      onGo(page, address);
    }
  };
  if (opening) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 }}>
        <ActivityIndicator color={theme.muted} />
        <AppText tone="muted">{m.connect_submitting()}</AppText>
      </View>
    );
  }
  return (
    <>
      <AppText tone="muted">{own ? m.connect_server_lead() : m.connect_aqmoney_lead()}</AppText>
      {own && (
        <Field
          label={m.connect_server_label()}
          placeholder="money.example.com"
          keyboardType="url"
          textContentType="URL"
          value={text}
          onChangeText={setText}
          editable={pending === null}
          error={asked && !address ? m.connect_server_invalid() : undefined}
          returnKeyType="go"
          onSubmitEditing={() => go("login")}
        >
          <AppText size="label" tone="muted">
            {m.connect_server_help()}
          </AppText>
        </Field>
      )}
      {error ? <Notice title={m.connect_failed()}>{aqmoneyErrorMessage(error)}</Notice> : null}
      <View style={{ gap: 10 }}>
        <Button busy={pending === "login"} disabled={pending !== null} onPress={() => go("login")}>
          {m.connect_submit()}
        </Button>
        {!again && (
          <Button
            variant="secondary"
            busy={pending === "create"}
            disabled={pending !== null}
            onPress={() => go("create")}
          >
            {m.connect_create_account()}
          </Button>
        )}
      </View>
    </>
  );
}
