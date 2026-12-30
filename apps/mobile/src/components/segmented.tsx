import SegmentedControl from "@expo/ui/community/segmented-control";
import { View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

/** One of a few choices, side by side: the system's own control. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  style,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  /** What is being chosen, for VoiceOver. */
  label: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View accessibilityLabel={label} style={style}>
      <SegmentedControl
        values={options.map((option) => option.label)}
        selectedIndex={options.findIndex((option) => option.value === value)}
        appearance={theme.dark ? "dark" : "light"}
        onChange={({ nativeEvent }) => {
          const next = options[nativeEvent.selectedSegmentIndex];
          if (next && next.value !== value) {
            tick();
            onChange(next.value);
          }
        }}
        style={{ height: 32 }}
      />
    </View>
  );
}
