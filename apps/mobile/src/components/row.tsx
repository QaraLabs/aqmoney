import { Pressable, View } from "react-native";
import type { PressableProps, StyleProp, ViewStyle } from "react-native";

import { useTheme } from "#/lib/theme.ts";

import { Icon } from "./icon.tsx";
import { AppText } from "./text.tsx";

/** Every screen's side margin. */
export const GUTTER = 16;

/** A list row that does something: its whole width lights up under the finger. */
export function PressRow({
  style,
  children,
  ...props
}: Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      style={({ pressed }) => [
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 14,
          minHeight: 44,
          paddingHorizontal: GUTTER,
          paddingVertical: 9,
          backgroundColor: pressed ? theme.selected : undefined,
        },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

/** A title over a muted second line; both end in dots before they push the amount away. */
export function RowText({
  title,
  detail,
  lines = 1,
  after,
  below,
  dimmed = false,
}: {
  title: string;
  detail?: string | null;
  /** How many the detail may take. */
  lines?: number;
  after?: React.ReactNode;
  below?: React.ReactNode;
  dimmed?: boolean;
}) {
  return (
    <View style={{ flex: 1, minWidth: 0, opacity: dimmed ? 0.6 : 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <AppText numberOfLines={1} style={{ flexShrink: 1 }}>
          {title}
        </AppText>
        {after}
      </View>
      {detail ? (
        <AppText size="sub" tone="muted" numberOfLines={lines}>
          {detail}
        </AppText>
      ) : null}
      {below}
    </View>
  );
}

export function Chevron() {
  const theme = useTheme();
  return <Icon name="chevron-forward" size={13} weight="semibold" color={theme.faint} />;
}

/** A section's name, large enough to scan by, and what stands at its end. */
export function SectionTitle({
  children,
  end,
  style,
}: {
  children: string;
  end?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          paddingHorizontal: GUTTER,
        },
        style,
      ]}
    >
      <AppText
        size="section"
        accessibilityRole="header"
        numberOfLines={2}
        style={{ flexShrink: 1 }}
      >
        {children}
      </AppText>
      {end}
    </View>
  );
}
