import { ActivityIndicator, Pressable, View } from "react-native";
import type { PressableProps, StyleProp, ViewStyle } from "react-native";

import { GLASS, useTheme } from "#/lib/theme.ts";

import { Icon } from "./icon.tsx";
import type { IconName } from "./icon.tsx";
import { AppText } from "./text.tsx";

type Variant = "primary" | "secondary" | "quiet" | "destructive";

export function Button({
  variant = "primary",
  icon,
  children,
  busy = false,
  disabled = false,
  small = false,
  style,
  ...props
}: Omit<PressableProps, "children" | "style" | "disabled"> & {
  variant?: Variant;
  icon?: IconName;
  children: string;
  busy?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const off = disabled || busy;
  const ink = {
    primary: theme.onPrimary,
    secondary: theme.text,
    quiet: theme.text,
    destructive: theme.negative,
  }[variant];
  const ground = {
    primary: theme.primary,
    secondary: theme.raised,
    quiet: undefined,
    destructive: theme.raised,
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      {...props}
      style={({ pressed }) => [
        {
          minHeight: small ? 34 : 50,
          paddingHorizontal: small ? 14 : 20,
          paddingVertical: small ? 6 : 8,
          borderRadius: small || GLASS ? 25 : 12,
          borderCurve: "continuous",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          backgroundColor: ground,
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={ink} size="small" />
      ) : (
        icon && <Icon name={icon} size={small ? 14 : 18} weight="medium" color={ink} />
      )}
      <AppText
        size={small ? "sub" : "title"}
        weight={small ? "medium" : "semibold"}
        numberOfLines={2}
        center
        style={{ color: ink, flexShrink: 1 }}
      >
        {children}
      </AppText>
    </Pressable>
  );
}

/** An icon alone, 44 points to the finger, with its name for VoiceOver. */
export function IconButton({
  name,
  label,
  size = 24,
  color,
  badge = false,
  style,
  ...props
}: Omit<PressableProps, "children" | "style"> & {
  name: IconName;
  label: string;
  size?: number;
  color?: string;
  badge?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...props}
      style={({ pressed }) => [
        {
          width: 44,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
          opacity: props.disabled ? 0.3 : pressed ? 0.5 : 1,
        },
        style,
      ]}
    >
      <Icon name={name} size={size} color={color ?? theme.muted} />
      {badge && (
        <View
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            width: 9,
            height: 9,
            borderRadius: 5,
            backgroundColor: theme.brand,
          }}
        />
      )}
    </Pressable>
  );
}

/** How tall the round buttons are, and what stands on their line. */
export const CONTROL = 36;

/** What a sheet's corners hold: the system's grey round button. */
export function RoundButton({
  name,
  label,
  onPress,
}: {
  name: IconName;
  label: string;
  /** Absent on a button that stands inside a menu, which takes the tap itself. */
  onPress?: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({
        width: CONTROL,
        height: CONTROL,
        borderRadius: CONTROL / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: theme.raised,
        opacity: pressed ? 0.5 : 1,
      })}
    >
      <Icon name={name} size={16} weight="bold" color={theme.muted} />
    </Pressable>
  );
}
