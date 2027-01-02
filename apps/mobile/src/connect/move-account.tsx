import { useState } from "react";
import { View } from "react-native";

import { makeKey } from "@aqmoney/core/connect/account-key.ts";
import { aqmoneyErrorMessage, isShared } from "@aqmoney/core/connect/error-message.ts";
import { useMoveAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Field, SecretField } from "#/components/field.tsx";
import { Notice } from "#/components/notice.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { refused } from "#/lib/haptics.ts";

import { KeepKey } from "./keep-key.tsx";

/**
 * An account with an email and a password becomes one that opens with a key: first the two, then the key to keep. One that
 * others share is moved only once the reader has read what that means for them.
 */
export function MoveAccount({
  server,
  keeping,
  onKeeping,
  onOpened,
}: {
  server: string;
  keeping: boolean;
  onKeeping: (keeping: boolean) => void;
  onOpened: () => void;
}) {
  const [made] = useState(() => makeKey(server));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [asked, setAsked] = useState(false);
  const [withMembers, setWithMembers] = useState(false);
  const move = useMoveAccount();
  const shared = isShared(move.error);
  /** What was refused was the other text. */
  const edit = (set: (text: string) => void) => (text: string) => {
    move.reset();
    set(text);
  };

  const submitCredentials = () => {
    setAsked(true);
    if (email.trim() === "" || password === "") {
      refused();
      return;
    }
    setWithMembers(shared);
    onKeeping(true);
  };

  if (keeping) {
    return (
      <>
        <View style={{ gap: 6 }}>
          <AppText
            size="screen"
            accessibilityRole="header"
            style={{ fontSize: 28, lineHeight: 34 }}
          >
            {m.key_title()}
          </AppText>
          <AppText tone="muted">{m.key_description()}</AppText>
        </View>
        <KeepKey
          text={made.text}
          submit={m.move_submit()}
          submitting={m.move_submitting()}
          pending={move.isPending}
          onSubmit={() => {
            void move
              .mutateAsync({ signIn: made.signIn, email: email.trim(), password, withMembers })
              .then((oldRemains) => {
                if (oldRemains) {
                  showToast({ title: m.move_old_remains(), tone: "error" });
                }
                onOpened();
              })
              // said above the email and the password, which are what may be wrong
              .catch(() => onKeeping(false));
          }}
        />
      </>
    );
  }

  return (
    <>
      <View style={{ gap: 6 }}>
        <AppText size="screen" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34 }}>
          {m.move_title()}
        </AppText>
        <AppText tone="muted">{m.move_description()}</AppText>
      </View>
      <Field
        label={m.move_email()}
        keyboardType="email-address"
        textContentType="username"
        autoComplete="username"
        value={email}
        onChangeText={edit(setEmail)}
        error={asked && email.trim() === "" ? m.members_required() : undefined}
        autoFocus
        returnKeyType="next"
      />
      <SecretField
        label={m.move_password()}
        show={m.lock_password_show()}
        hide={m.lock_password_hide()}
        value={password}
        onChangeText={edit(setPassword)}
        error={asked && password === "" ? m.members_required() : undefined}
        returnKeyType="go"
        onSubmitEditing={submitCredentials}
      />
      {move.error && (
        <Notice title={shared ? undefined : m.move_failed()} tone={shared ? "caution" : "negative"}>
          {aqmoneyErrorMessage(move.error)}
        </Notice>
      )}
      <Button onPress={submitCredentials}>
        {shared ? m.move_shared_confirm() : m.lock_new_submit()}
      </Button>
    </>
  );
}
