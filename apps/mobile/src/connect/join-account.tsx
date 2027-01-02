import { useState } from "react";
import { View } from "react-native";

import { makeKey } from "@aqmoney/core/connect/account-key.ts";
import { useJoinAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { AppText } from "#/components/text.tsx";

import { KeepKey } from "./keep-key.tsx";

/** An invitation to a shared account: whoever gave it knows it, so the reader's own key takes its place first. */
export function JoinAccount({
  invitation,
  onOpened,
}: {
  invitation: Required<SignIn>;
  onOpened: () => void;
}) {
  const [made] = useState(() => makeKey(invitation.server));
  const join = useJoinAccount();
  return (
    <>
      <View style={{ gap: 6 }}>
        <AppText size="screen" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34 }}>
          {m.join_title()}
        </AppText>
        <AppText tone="muted">{m.join_description()}</AppText>
      </View>
      <KeepKey
        text={made.text}
        submit={m.join_submit()}
        submitting={m.connect_submitting()}
        pending={join.isPending}
        failure={join.error ? { title: m.connect_failed(), error: join.error } : undefined}
        onSubmit={() =>
          void join.mutateAsync({ invitation, signIn: made.signIn }).then(onOpened, () => {})
        }
      />
    </>
  );
}
