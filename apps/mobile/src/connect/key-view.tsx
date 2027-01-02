import { setStringAsync } from "expo-clipboard";
import { useContext, useMemo } from "react";
import { Platform, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { qrCode } from "@aqmoney/core/lib/qr.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { CARD_RADIUS, OnSheet } from "#/components/group.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { exportFile } from "#/settings/export-file.ts";

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });

/** Black on white in the dark too: a camera reads it only so. */
function KeyCode({ text }: { text: string }) {
  const { path, size } = useMemo(() => qrCode(text), [text]);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={m.account_key_qr()}
      style={{
        alignSelf: "center",
        padding: 10,
        borderRadius: CARD_RADIUS,
        borderCurve: "continuous",
        backgroundColor: "#ffffff",
      }}
    >
      <Svg width={180} height={180} viewBox={`0 0 ${size} ${size}`}>
        <Path d={path} fill="#000000" />
      </Svg>
    </View>
  );
}

/** An account key to keep or to enter elsewhere: as text, as a file, and as a code for another device's camera. */
export function KeyView({ text }: { text: string }) {
  const theme = useTheme();
  const sheet = useContext(OnSheet);
  const [key = "", server] = text.split("@");
  const lines = key.match(/.{14}(?=-|$)/g) ?? [key];

  const copy = () =>
    void setStringAsync(text).then(
      () => {
        succeeded();
        showToast({ title: m.token_copied(), tone: "success" });
      },
      () => showToast({ title: m.account_key_copy_failed(), tone: "error" }),
    );

  const share = () =>
    void exportFile(
      "aqmoney-account-key.txt",
      `${m.account_key()}\n\n${text}\n\n${m.account_key_warning()}\n`,
      "text/plain",
    ).catch(() => showToast({ title: m.auth_error_unknown(), tone: "error" }));

  return (
    <View style={{ gap: 14 }}>
      <View
        style={{
          paddingHorizontal: 16,
          paddingVertical: 14,
          borderRadius: CARD_RADIUS,
          borderCurve: "continuous",
          backgroundColor: sheet ? theme.sheetCell : theme.surface,
          gap: 4,
          alignItems: "center",
        }}
      >
        <AppText
          selectable
          center
          accessibilityLabel={m.account_key()}
          style={{
            fontFamily: MONO,
            fontSize: 16,
            lineHeight: 26,
            letterSpacing: 0.4,
          }}
        >
          {lines.join("\n")}
        </AppText>
        {server && (
          <AppText
            selectable
            size="label"
            tone="muted"
            center
            style={{ fontFamily: MONO, lineHeight: 20 }}
          >
            @{server}
          </AppText>
        )}
      </View>
      <KeyCode text={text} />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button variant="secondary" icon="copy" style={{ flex: 1 }} onPress={copy}>
          {m.token_copy()}
        </Button>
        <Button variant="secondary" icon="share-outline" style={{ flex: 1 }} onPress={share}>
          {m.key_save()}
        </Button>
      </View>
    </View>
  );
}
