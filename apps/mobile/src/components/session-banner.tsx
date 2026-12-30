import { useRouter } from "expo-router";
import { View } from "react-native";

import { useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { Button } from "./button.tsx";
import { Icon } from "./icon.tsx";
import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";

/** Above every screen: the figures are no longer fresh ones. That they are the demo's, only Settings says. */
export function SessionBanner() {
  useLocale();
  const session = useSession();
  const router = useRouter();
  const theme = useTheme();
  if (session !== "expired") {
    return null;
  }
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 40,
        paddingLeft: GUTTER,
        paddingRight: 4,
      }}
    >
      <Icon name="alert-circle" size={16} color={theme.caution} />
      <AppText size="label" style={{ flex: 1 }} accessibilityLabel={m.session_expired_banner()}>
        {m.session_expired_banner_short()}
      </AppText>
      <Button small variant="quiet" onPress={() => router.push("/reconnect")}>
        {m.session_expired_sign_in_short()}
      </Button>
    </View>
  );
}
