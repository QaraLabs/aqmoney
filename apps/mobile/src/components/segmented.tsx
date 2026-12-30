import { useState } from "react";
import { Pressable, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import Animated from "react-native-reanimated";

import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

import { CONTROL } from "./button.tsx";
import { AppText } from "./text.tsx";

const INNER = 3;

/**
 * One of a few choices, side by side. Drawn here, not by the system: its own control is a little off the height, the
 * line and the grey of the round buttons it stands between.
 */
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
  // each is as wide as its word and an equal part of the rest, so the gaps between the words are the same
  const [places, setPlaces] = useState<Partial<Record<T, { x: number; width: number }>>>({});
  const place = places[value];
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={[
        {
          height: CONTROL,
          flexDirection: "row",
          padding: INNER,
          borderRadius: CONTROL / 2,
          backgroundColor: theme.raised,
        },
        style,
      ]}
    >
      {place && (
        <Animated.View
          style={{
            position: "absolute",
            top: INNER,
            bottom: INNER,
            left: 0,
            width: place.width,
            borderRadius: CONTROL / 2 - INNER,
            backgroundColor: theme.thumb,
            transform: [{ translateX: place.x }],
            transitionProperty: ["transform", "width"],
            transitionDuration: 220,
            transitionTimingFunction: "ease-out",
          }}
        />
      )}
      {options.map((option) => (
        <Pressable
          key={option.value}
          accessibilityRole="tab"
          accessibilityState={{ selected: option.value === value }}
          hitSlop={{ top: 4, bottom: 4 }}
          onLayout={({ nativeEvent: { layout } }) =>
            setPlaces((before) => ({ ...before, [option.value]: layout }))
          }
          onPress={() => {
            if (option.value !== value) {
              tick();
              onChange(option.value);
            }
          }}
          style={({ pressed }) => ({
            flexGrow: 1,
            flexShrink: 1,
            justifyContent: "center",
            paddingHorizontal: 6,
            opacity: pressed && option.value !== value ? 0.5 : 1,
          })}
        >
          <AppText
            weight="medium"
            maxFontSizeMultiplier={1.15}
            center
            fit
            style={{ fontSize: 14, lineHeight: 18 }}
          >
            {option.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}
