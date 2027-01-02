import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { NewKey } from "@aqmoney/core/connect/account-key.ts";
import { sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { AQMONEY_SERVER } from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import {
  startDemo,
  useBackend,
  useEarlierServer,
  useSyncServer,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button, RoundButton } from "#/components/button.tsx";
import { Logo } from "#/components/logo.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { resetView } from "#/lib/view.ts";

import { AccountSignIn } from "./account-sign-in.tsx";
import type { AccountStep } from "./account-sign-in.tsx";
import { JoinAccount } from "./join-account.tsx";
import { KeepKey } from "./keep-key.tsx";
import { MoveAccount } from "./move-account.tsx";
import { SavedZenMoney } from "./saved-zenmoney.tsx";
import { StartAccount } from "./start-account.tsx";
import { TokenField } from "./token-field.tsx";
import { useOpenAccount } from "./use-open-account.ts";
import type { OpenAccount } from "./use-open-account.ts";

type Kept = "zenmoney" | "aqmoney" | "server";

type Step =
  | { kind: "ways" }
  | { kind: "sign-in"; kept: Kept }
  | { kind: "keep"; made: NewKey; from: "aqmoney" | "server" }
  | { kind: "start" | "join"; signIn: Required<SignIn>; from: "aqmoney" | "server" }
  | {
      kind: "choose";
      signIn: Required<SignIn>;
      zenmoneyToken: string;
      from: "aqmoney" | "server";
    }
  | { kind: "move"; server: string; from?: "aqmoney" | "server" };

const titles: Record<Kept, () => string> = {
  zenmoney: m.connect_zenmoney,
  aqmoney: m.connect_with_aqmoney,
  server: m.connect_backend_server,
};

const HEADLINE = { fontSize: 28, lineHeight: 34 } as const;

// Sign in, in two steps: the ways in under the mark, then the one that was picked, by itself. `onClose` is there when
// it stands over an app whose sign-in has expired. The session that opens takes the screen away.
export function ConnectScreen({ onClose }: { onClose?: () => void }) {
  useLocale();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const connect = useOpenAccount(onClose);
  const backend = useBackend();
  const openServer = useSyncServer();
  const earlier = useEarlierServer();
  // over an expired sign-in it starts on the server that account is on
  const [current] = useState(backend === "aqmoney" ? openServer : null);
  const initialKept: Kept | null = !onClose
    ? null
    : current && current !== AQMONEY_SERVER
      ? "server"
      : (backend ?? null);
  const [picked, setPicked] = useState<Step | undefined>(() =>
    initialKept ? { kind: "sign-in", kept: initialKept } : undefined,
  );
  const [moveKeeping, setMoveKeeping] = useState(false);
  const [demo, setDemo] = useState(false);

  // whoever was signed in to an email/password account on this device starts with moving it
  const step: Step =
    picked ?? (!onClose && earlier !== null ? { kind: "move", server: earlier } : { kind: "ways" });

  const finish = () => {
    resetView();
    onClose?.();
  };

  const pickKept = (kept: Kept) => {
    connect.reset();
    setMoveKeeping(false);
    setPicked({ kind: "sign-in", kept });
  };

  const goBack = () => {
    connect.reset();
    if (step.kind === "move" && moveKeeping) {
      setMoveKeeping(false);
      return;
    }
    if (step.kind === "sign-in") {
      setPicked({ kind: "ways" });
      return;
    }
    if (step.kind === "move") {
      setPicked(step.from ? { kind: "sign-in", kept: step.from } : { kind: "ways" });
      return;
    }
    if (step.kind !== "ways") {
      setPicked({ kind: "sign-in", kept: step.from });
    }
  };

  const onAccountStep = (from: "aqmoney" | "server") => (next: AccountStep) => {
    setMoveKeeping(false);
    setPicked({ ...next, from });
  };

  if (step.kind === "ways") {
    return (
      <Ways
        onPick={pickKept}
        onClose={onClose}
        demo={demo}
        onDemo={() => {
          setDemo(true);
          startDemo(queryClient)
            .catch(() => showToast({ title: m.demo_failed(), tone: "error" }))
            .finally(() => setDemo(false));
        }}
      />
    );
  }

  const body = () => {
    switch (step.kind) {
      case "keep":
        return (
          <>
            <View style={{ gap: 6 }}>
              <AppText size="screen" accessibilityRole="header" style={HEADLINE}>
                {m.key_title()}
              </AppText>
              <AppText tone="muted">{m.key_description()}</AppText>
            </View>
            <KeepKey
              text={step.made.text}
              submit={m.lock_new_submit()}
              onSubmit={() =>
                setPicked({ kind: "start", signIn: step.made.signIn, from: step.from })
              }
            />
          </>
        );
      case "start":
        return <StartAccount signIn={step.signIn} onOpened={finish} />;
      case "join":
        return <JoinAccount invitation={step.signIn} onOpened={finish} />;
      case "choose":
        return (
          <SavedZenMoney
            signIn={step.signIn}
            zenmoneyToken={step.zenmoneyToken}
            connect={connect}
            onStep={onAccountStep(step.from)}
            onOpened={finish}
          />
        );
      case "move":
        return (
          <MoveAccount
            server={step.server}
            keeping={moveKeeping}
            onKeeping={setMoveKeeping}
            onOpened={finish}
          />
        );
      case "sign-in":
        return step.kept === "zenmoney" ? (
          <ZenMoneySignIn connect={connect} />
        ) : (
          <AccountSignIn
            key={step.kept}
            own={step.kept === "server"}
            address={current === AQMONEY_SERVER ? null : current}
            again={onClose !== undefined}
            onStep={onAccountStep(step.kept)}
            onOpened={finish}
          />
        );
    }
  };

  return (
    <View
      style={{ flex: 1, backgroundColor: theme.background, paddingTop: onClose ? 16 : insets.top }}
    >
      <View
        style={{
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: GUTTER,
        }}
      >
        <RoundButton name="chevron-back" label={m.nav_back()} onPress={goBack} />
        {onClose && <RoundButton name="close" label={m.close()} onPress={onClose} />}
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{
          gap: 20,
          paddingHorizontal: GUTTER,
          paddingTop: 16,
          paddingBottom: insets.bottom + 24,
        }}
      >
        {step.kind === "sign-in" && (
          <AppText size="screen" accessibilityRole="header" style={HEADLINE}>
            {titles[step.kept]()}
          </AppText>
        )}
        {body()}
      </ScrollView>
    </View>
  );
}

/** The app's name, and the ways into it under the thumb. */
function Ways({
  onPick,
  onClose,
  demo,
  onDemo,
}: {
  onPick: (kept: Kept) => void;
  onClose: (() => void) | undefined;
  demo: boolean;
  onDemo: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.background,
        paddingTop: onClose ? 16 : insets.top,
        paddingHorizontal: GUTTER,
        paddingBottom: Math.max(insets.bottom, 16),
      }}
    >
      {onClose && (
        <View style={{ alignItems: "flex-end" }}>
          <RoundButton name="close" label={m.close()} onPress={onClose} />
        </View>
      )}
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 6 }}>
        <Logo size={64} />
        <AppText
          accessibilityRole="header"
          weight="bold"
          center
          style={{ fontSize: 30, lineHeight: 36, paddingTop: 16 }}
        >
          AqMoney
        </AppText>
        <AppText tone="muted" center>
          {m.landing_title()}
        </AppText>
      </View>
      <View style={{ gap: 10 }}>
        <Button disabled={demo} onPress={() => onPick("zenmoney")}>
          {m.connect_zenmoney()}
        </Button>
        <Button variant="secondary" disabled={demo} onPress={() => onPick("aqmoney")}>
          {m.connect_with_aqmoney()}
        </Button>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 8, paddingTop: 14 }}>
        <Button small variant="quiet" disabled={demo} onPress={() => onPick("server")}>
          {m.connect_backend_server()}
        </Button>
        {!onClose && (
          <Button small variant="quiet" busy={demo} onPress={onDemo}>
            {m.connect_demo()}
          </Button>
        )}
      </View>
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
        autoFocus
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
