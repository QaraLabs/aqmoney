import { View } from "react-native";

import { useTheme } from "#/lib/theme.ts";

/** A bar for each month it lasts, and no more than still read as bars. */
const STEPS = { least: 6, most: 24 };

/** How long the money lasts with nothing coming in: what is left at the start of each month, down to the last one. */
export function RunwayBars({ days }: { days: number }) {
  const theme = useTheme();
  const steps = Math.min(Math.max(Math.round(days / 30), STEPS.least), STEPS.most);
  return (
    <View
      accessibilityElementsHidden
      style={{ height: 52, flexDirection: "row", alignItems: "flex-end", gap: 4 }}
    >
      {Array.from({ length: steps }, (_, step) => (
        <View
          key={step}
          style={{
            flex: 1,
            height: `${((steps - step) / steps) * 100}%`,
            borderRadius: 4,
            borderCurve: "continuous",
            backgroundColor: theme.income,
            opacity: 1 - (step / steps) * 0.7,
          }}
        />
      ))}
    </View>
  );
}
