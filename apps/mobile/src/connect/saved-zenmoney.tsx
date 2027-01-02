import { View } from "react-native";

import { aqmoneyErrorMessage, sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { useOpenAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Notice } from "#/components/notice.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";

import type { AccountStep } from "./account-sign-in.tsx";
import type { OpenAccount } from "./use-open-account.ts";

/** The account keeps the ZenMoney token of a reader of ZenMoney: they open that, or the account itself. */
export function SavedZenMoney({
  signIn,
  zenmoneyToken,
  connect,
  onStep,
  onOpened,
}: {
  signIn: Required<SignIn>;
  zenmoneyToken: string;
  connect: OpenAccount;
  onStep: (step: AccountStep) => void;
  onOpened: () => void;
}) {
  const aqmoney = useOpenAccount();
  const busy = connect.isPending || aqmoney.isPending;
  const failure = connect.error
    ? sessionErrorMessage(connect.error)
    : aqmoney.error
      ? aqmoneyErrorMessage(aqmoney.error)
      : undefined;

  return (
    <>
      <View style={{ gap: 6 }}>
        <AppText size="screen" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34 }}>
          {m.setup_restore_title()}
        </AppText>
        <AppText tone="muted">{m.setup_restore_description()}</AppText>
      </View>
      {failure && <Notice title={m.connect_failed()}>{failure}</Notice>}
      <View style={{ gap: 10 }}>
        <Button
          busy={connect.isPending}
          disabled={busy}
          onPress={() =>
            connect.mutate({
              token: zenmoneyToken,
              link: { server: signIn.server, key: signIn.token },
            })
          }
        >
          {m.setup_restore_zenmoney()}
        </Button>
        <Button
          variant="secondary"
          busy={aqmoney.isPending}
          disabled={busy}
          onPress={() =>
            void aqmoney
              .mutateAsync({ ...signIn, anyway: true })
              .then((opened) => {
                if (opened.next === "start" || opened.next === "join") {
                  onStep({ kind: opened.next, signIn });
                  return;
                }
                if (opened.next === "nothing") {
                  if (opened.mirrorOff) {
                    showToast({ title: m.setup_mirror_failed(), tone: "error" });
                  }
                  onOpened();
                }
              })
              .catch(() => {})
          }
        >
          {m.setup_restore_aqmoney()}
        </Button>
      </View>
    </>
  );
}
