import { useContext, useState } from "react";
import { Pressable, View } from "react-native";

import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { CARD_RADIUS, OnSheet } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { AppText } from "#/components/text.tsx";
import { refused, tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

import { KeyView } from "./key-view.tsx";

/** A new key, to be kept before it is used: whoever goes on without it loses the account with this device. */
export function KeepKey({
  text,
  submit,
  submitting = submit,
  pending = false,
  failure,
  onSubmit,
}: {
  text: string;
  submit: string;
  submitting?: string;
  pending?: boolean;
  failure?: { title: string; error: unknown } | undefined;
  onSubmit: () => void;
}) {
  const theme = useTheme();
  const sheet = useContext(OnSheet);
  const [saved, setSaved] = useState(false);
  const [asked, setAsked] = useState(false);
  const missing = asked && !saved;

  const confirm = () => {
    setAsked(true);
    if (!saved) {
      refused();
      return;
    }
    if (!pending) {
      onSubmit();
    }
  };

  return (
    <View style={{ gap: 16 }}>
      <KeyView text={text} />
      <View style={{ gap: 6 }}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: saved, disabled: pending }}
          disabled={pending}
          onPress={() => {
            tick();
            setSaved((was) => !was);
          }}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            minHeight: 50,
            paddingHorizontal: GUTTER,
            paddingVertical: 10,
            borderRadius: CARD_RADIUS,
            borderCurve: "continuous",
            borderWidth: 1,
            borderColor: missing ? theme.negative : "transparent",
            backgroundColor: sheet ? theme.sheetCell : theme.surface,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Icon
            name={saved ? "checkmark-circle" : "ellipse-outline"}
            size={22}
            color={saved ? theme.brand : missing ? theme.negative : theme.muted}
          />
          <AppText style={{ flex: 1 }}>{m.key_saved()}</AppText>
        </Pressable>
        {missing && (
          <AppText size="label" tone="negative" style={{ paddingHorizontal: GUTTER }}>
            {m.key_saved_required()}
          </AppText>
        )}
      </View>
      {failure && <Notice title={failure.title}>{aqmoneyErrorMessage(failure.error)}</Notice>}
      <Button busy={pending} disabled={pending} onPress={confirm}>
        {pending ? submitting : submit}
      </Button>
    </View>
  );
}
