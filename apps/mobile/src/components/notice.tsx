import { View } from "react-native";

import { useTheme } from "#/lib/theme.ts";

import { CARD_RADIUS } from "./group.tsx";
import { Icon } from "./icon.tsx";
import { AppText } from "./text.tsx";

/** What went wrong or needs the reader, beside what it is about. */
export function Notice({
  title,
  children,
  tone = "negative",
  action,
}: {
  title?: string | undefined;
  children: string;
  tone?: "negative" | "caution";
  action?: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        gap: 12,
        padding: 14,
        borderRadius: CARD_RADIUS,
        borderCurve: "continuous",
        backgroundColor: theme.raised,
      }}
    >
      <Icon name="alert-circle" size={20} color={theme[tone]} />
      <View style={{ flex: 1, gap: 4, alignItems: "flex-start" }}>
        {title && (
          <AppText size="label" weight="medium">
            {title}
          </AppText>
        )}
        <AppText size="label" tone={title ? "muted" : "text"}>
          {children}
        </AppText>
        {action}
      </View>
    </View>
  );
}
