import { StyleSheet, Text, useWindowDimensions } from "react-native";
import type { TextProps } from "react-native";

import { useTheme } from "#/lib/theme.ts";
import type { Colors } from "#/lib/theme.ts";

// The system's own font, San Francisco, in Apple's text styles.
export const weights = { regular: "400", medium: "500", semibold: "600", bold: "700" } as const;

export type TextSize =
  | "caption"
  | "label"
  | "sub"
  | "body"
  | "title"
  | "section"
  | "screen"
  | "display";

const sizes = StyleSheet.create({
  caption: { fontSize: 12, lineHeight: 16 },
  label: { fontSize: 13, lineHeight: 18 },
  sub: { fontSize: 15, lineHeight: 20 },
  body: { fontSize: 17, lineHeight: 22 },
  title: { fontSize: 17, lineHeight: 22, fontWeight: weights.semibold },
  section: { fontSize: 20, lineHeight: 25, fontWeight: weights.semibold },
  screen: { fontSize: 22, lineHeight: 28, fontWeight: weights.bold },
  display: { fontSize: 44, lineHeight: 52, fontWeight: weights.bold },
});

// Text follows the size set in iOS. What stands in a fixed place (a bar, a figure across the screen) grows less.
const growth: Record<TextSize, number> = {
  caption: 1.5,
  label: 1.6,
  sub: 1.6,
  body: 1.6,
  title: 1.6,
  section: 1.5,
  screen: 1.3,
  display: 1.15,
};

export type Tone = keyof Pick<
  Colors,
  | "text"
  | "muted"
  | "faint"
  | "income"
  | "negative"
  | "caution"
  | "savings"
  | "transfer"
  | "onPrimary"
>;

export interface AppTextProps extends TextProps {
  size?: TextSize;
  tone?: Tone;
  weight?: keyof typeof weights;
  center?: boolean;
  /** Digits of one width, so figures line up and do not jump. Not for words: it stretches a hyphen. */
  figures?: boolean;
  /** One line that shrinks to its place. Only for words and figures of a known length. */
  fit?: boolean;
}

export function AppText({ fit = false, ...props }: AppTextProps) {
  return fit ? <FittedText {...props} /> : <PlainText {...props} />;
}

/**
 * iOS looks for a size at which the line fits its box both ways, but the line's height stays as set,
 * and the box is rounded: a box a hair too low fits at no size, and the text shrinks to nothing. A
 * point more keeps the search to the width. `minimumFontScale` is not read here by React Native.
 */
function FittedText({ size = "body", style, ...props }: AppTextProps) {
  const { fontScale } = useWindowDimensions();
  const height = StyleSheet.flatten(style)?.lineHeight ?? sizes[size].lineHeight;
  const scale = Math.min(fontScale, props.maxFontSizeMultiplier ?? growth[size]);
  return (
    <PlainText
      {...props}
      size={size}
      numberOfLines={1}
      adjustsFontSizeToFit
      style={[{ minHeight: Math.ceil(height * scale) + 1 }, style]}
    />
  );
}

function PlainText({
  size = "body",
  tone = "text",
  weight,
  center = false,
  figures = false,
  style,
  ...props
}: Omit<AppTextProps, "fit">) {
  const theme = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={growth[size]}
      {...props}
      style={[
        sizes[size],
        { color: theme[tone] },
        figures && { fontVariant: ["tabular-nums"] },
        weight && { fontWeight: weights[weight] },
        center && { textAlign: "center" },
        style,
      ]}
    />
  );
}
