import { setStringAsync } from "expo-clipboard";
import { useEffect, useState } from "react";
import { AppState, View } from "react-native";

import { useReadToken } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { GUTTER } from "#/components/row.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";

const copy = (value: string) =>
  void setStringAsync(value).then(
    () => showToast({ title: m.token_copied(), tone: "success" }),
    () => showToast({ title: m.token_copy_failed(), tone: "error" }),
  );

/**
 * The ZenMoney token this phone keeps (DESIGN.md, Token), read when the reader asks for it. It goes when they hide it,
 * leave the screen or leave the app, so it is not in the app switcher's picture either.
 */
export function TokenSection() {
  const readToken = useReadToken();
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        setToken(null);
      }
    });
    return () => subscription.remove();
  }, []);
  const show = () =>
    void readToken().then(setToken, () =>
      showToast({ title: m.token_read_failed(), tone: "error" }),
    );
  return (
    <View style={{ gap: 10, paddingHorizontal: GUTTER, paddingVertical: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText>{m.token_title()}</AppText>
          <AppText size="label" tone="muted">
            {m.token_warning()}
          </AppText>
        </View>
        <Button
          small
          variant="secondary"
          icon={token === null ? "eye" : "eye-off"}
          onPress={() => (token === null ? show() : setToken(null))}
        >
          {token === null ? m.token_show() : m.token_hide()}
        </Button>
      </View>
      {token !== null && (
        <View style={{ gap: 8, alignItems: "flex-start" }}>
          <AppText size="label" selectable accessibilityLabel={m.connect_token_label()}>
            {token}
          </AppText>
          <Button small variant="secondary" icon="copy" onPress={() => copy(token)}>
            {m.token_copy()}
          </Button>
        </View>
      )}
    </View>
  );
}
