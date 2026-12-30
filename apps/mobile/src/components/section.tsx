import { View } from "react-native";

import { GUTTER } from "./row.tsx";
import { AppText } from "./text.tsx";

// The parts of a page: a name with what belongs to it at the other edge, and rows under it on the page itself.

/** A part of a page, and what stands at the other edge. */
export function Heading({ children, end }: { children: string; end?: React.ReactNode }) {
  return (
    <View
      style={{
        minHeight: 52,
        gap: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: GUTTER,
      }}
    >
      {/* what is beside it gives way, never the name */}
      <AppText size="section" accessibilityRole="header" numberOfLines={1}>
        {children}
      </AppText>
      {end}
    </View>
  );
}

/** What the rows under it have in common, a day or a part of a part, and their sum. */
export function Subheading({ children, end }: { children: string; end?: React.ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: 12,
        paddingTop: 18,
        paddingBottom: 4,
        paddingHorizontal: GUTTER,
      }}
    >
      <AppText
        size="sub"
        tone="muted"
        accessibilityRole="header"
        numberOfLines={1}
        style={{ flexShrink: 1 }}
      >
        {children}
      </AppText>
      {end}
    </View>
  );
}
