import { setStringAsync } from "expo-clipboard";
import { useContext, useMemo, useRef, useState } from "react";
import { Platform, Share, View } from "react-native";
import Svg, { G, Path, Rect, Text as SvgText } from "react-native-svg";

import { keyLink } from "@aqmoney/core/connect/account-key.ts";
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
const PICTURE_WIDTH = 1000;
const PICTURE_HEIGHT = 1240;
const PICTURE_CODE = 640;

/** The key as it is shown: three groups a line, then its server when it is not ours. */
function keyLines(text: string): ReadonlyArray<string> {
  const [key = "", server] = text.split("@");
  return [...(key.match(/.{14}(?=-|$)/g) ?? [key]), ...(server ? [`@${server}`] : [])];
}

/** Splits a long warning into two lines so SVG text never clips at the picture's edges. */
function warningLines(text: string): ReadonlyArray<string> {
  if (text.length <= 48) {
    return [text];
  }
  const sentence = text.indexOf(". ");
  if (sentence > 16 && sentence < text.length - 10) {
    return [text.slice(0, sentence + 1), text.slice(sentence + 2)];
  }
  const middle = Math.floor(text.length / 2);
  const after = text.indexOf(" ", middle);
  const before = text.lastIndexOf(" ", middle);
  const at =
    before === -1 ? after : after === -1 || middle - before <= after - middle ? before : after;
  return at === -1 ? [text] : [text.slice(0, at), text.slice(at + 1)];
}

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

/**
 * The key as a picture to keep: its code, which any camera opens the account with, and its text to type. Kept mounted
 * off-screen so `toDataURL` renders a crisp PNG on demand without affecting layout.
 */
function KeyPicture({
  ref,
  text,
  link,
}: {
  ref: React.RefObject<Svg | null>;
  text: string;
  link: string;
}) {
  const { path, size } = useMemo(() => qrCode(link), [link]);
  const lines = keyLines(text);
  const warning = warningLines(m.account_key_warning());
  const warningTop = warning.length === 1 ? 1180 : 1148;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", width: 0, height: 0, overflow: "hidden", opacity: 0 }}
    >
      <Svg
        ref={ref}
        width={PICTURE_WIDTH / 2}
        height={PICTURE_HEIGHT / 2}
        viewBox={`0 0 ${PICTURE_WIDTH} ${PICTURE_HEIGHT}`}
      >
        {/* black on white, whatever the theme: it may be printed, and a camera reads it only so */}
        <Rect x={0} y={0} width={PICTURE_WIDTH} height={PICTURE_HEIGHT} fill="#ffffff" />
        <SvgText
          x={PICTURE_WIDTH / 2}
          y={110}
          fill="#000000"
          fontSize={56}
          fontWeight="600"
          textAnchor="middle"
        >
          {m.app_name()}
        </SvgText>
        <SvgText
          x={PICTURE_WIDTH / 2}
          y={170}
          fill="#000000"
          fontSize={34}
          fontWeight="400"
          textAnchor="middle"
        >
          {m.account_key()}
        </SvgText>
        <G
          transform={`translate(${(PICTURE_WIDTH - PICTURE_CODE) / 2}, 200) scale(${PICTURE_CODE / size})`}
        >
          <Path d={path} fill="#000000" />
        </G>
        {lines.map((line, at) => (
          <SvgText
            key={line}
            x={PICTURE_WIDTH / 2}
            y={910 + at * 56}
            fill="#000000"
            fontFamily={MONO}
            fontSize={line.length > 26 ? Math.max(24, Math.floor(920 / (line.length * 0.62))) : 42}
            fontWeight="500"
            textAnchor="middle"
          >
            {line}
          </SvgText>
        ))}
        {warning.map((line, at) => (
          <SvgText
            key={line}
            x={PICTURE_WIDTH / 2}
            y={warningTop + at * 38}
            fill="#000000"
            fontSize={28}
            fontWeight="400"
            textAnchor="middle"
          >
            {line}
          </SvgText>
        ))}
      </Svg>
    </View>
  );
}

/**
 * An account key: a code that any camera opens the account with, its text, and a picture of both to keep. One that is
 * `given` to someone else is a link to send them.
 */
export function KeyView({
  text,
  given = false,
  onSaved,
}: {
  text: string;
  given?: boolean;
  onSaved?: () => void;
}) {
  const theme = useTheme();
  const sheet = useContext(OnSheet);
  const pictureRef = useRef<Svg>(null);
  const [saving, setSaving] = useState(false);
  const link = keyLink(text);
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

  const shareLink = () =>
    void Share.share({ message: link }).catch(() =>
      showToast({ title: m.key_copy_link_failed(), tone: "error" }),
    );

  const savePicture = async () => {
    if (saving) {
      return;
    }
    setSaving(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const svg = pictureRef.current;
        if (!svg) {
          reject(new Error("No picture"));
          return;
        }
        svg.toDataURL((data?: string) => (data ? resolve(data) : reject(new Error("No picture"))), {
          width: PICTURE_WIDTH / 2,
          height: PICTURE_HEIGHT / 2,
        });
      });
      await exportFile("aqmoney-key.png", base64, "image/png", { encoding: "base64" });
      onSaved?.();
    } catch {
      showToast({ title: m.key_save_failed(), tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <KeyCode text={link} />
      {!given && <KeyPicture ref={pictureRef} text={text} link={link} />}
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
      {given ? (
        <Button icon="share-outline" onPress={shareLink}>
          {m.key_share_link()}
        </Button>
      ) : (
        <View style={{ gap: 10 }}>
          <Button icon="share-outline" busy={saving} onPress={() => void savePicture()}>
            {m.key_save()}
          </Button>
          <Button variant="secondary" icon="copy" disabled={saving} onPress={copy}>
            {m.key_copy()}
          </Button>
        </View>
      )}
    </View>
  );
}
