import { useState } from "react";
import { View } from "react-native";

import { aqmoneyErrorMessage, isShared } from "@aqmoney/core/connect/error-message.ts";
import { useMoveAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Field, SecretField } from "#/components/field.tsx";
import { Notice } from "#/components/notice.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { refused } from "#/lib/haptics.ts";

import { offerSpareKey } from "./spare-key.tsx";

/**
 * An account with an email and a password becomes an encrypted one. One that others share is moved only once the
 * reader has read what that means for them.
 */
export function MoveAccount({ server, onOpened }: { server: string; onOpened: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [asked, setAsked] = useState(false);
  const move = useMoveAccount();
  const shared = isShared(move.error);
  /** What was refused was the other text. */
  const edit = (set: (text: string) => void) => (text: string) => {
    move.reset();
    set(text);
  };

  const submit = () => {
    setAsked(true);
    if (email.trim() === "" || password === "" || move.isPending) {
      if (!move.isPending) {
        refused();
      }
      return;
    }
    void move.mutateAsync({ server, email: email.trim(), password, withMembers: shared }).then(
      (oldRemains) => {
        if (oldRemains) {
          showToast({ title: m.move_old_remains(), tone: "error" });
        }
        offerSpareKey();
        onOpened();
      },
      () => {}, // said above the button
    );
  };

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
        editable={!move.isPending}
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
        editable={!move.isPending}
        error={asked && password === "" ? m.members_required() : undefined}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      {move.error && (
        <Notice title={shared ? undefined : m.move_failed()} tone={shared ? "caution" : "negative"}>
          {aqmoneyErrorMessage(move.error)}
        </Notice>
      )}
      <Button busy={move.isPending} disabled={move.isPending} onPress={submit}>
        {move.isPending ? m.move_submitting() : shared ? m.move_shared_confirm() : m.move_submit()}
      </Button>
    </>
  );
}
