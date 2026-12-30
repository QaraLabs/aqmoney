import Ionicons from "@expo/vector-icons/Ionicons";
import { GlassView } from "expo-glass-effect";
import { useRouter, useSegments } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { tap, tick } from "#/lib/haptics.ts";
import { GLASS, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { tapAgain } from "#/lib/view.ts";

import { Icon } from "./icon.tsx";
import { AppText } from "./text.tsx";

export const DOCK_HEIGHT = 62;
const SIDE = 16;
const INNER = 4;

/** The home indicator's strip is empty but for the line itself, so the dock stands partly in it. */
const useDockBottom = () => Math.max(useSafeAreaInsets().bottom - 12, 12);

/** What floats over a screen: the system's glass on iOS 26, a near-solid sheet with a hairline before it. */
function Floating({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const shape = { height: DOCK_HEIGHT, borderRadius: DOCK_HEIGHT / 2 } as const;
  return GLASS ? (
    <GlassView isInteractive colorScheme={theme.dark ? "dark" : "light"} style={[shape, style]}>
      {children}
    </GlassView>
  ) : (
    <View
      style={[
        shape,
        {
          backgroundColor: theme.float,
          borderWidth: 0.5,
          borderColor: theme.outlineStrong,
          shadowColor: "#000000",
          shadowOpacity: theme.dark ? 0.5 : 0.14,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 6 },
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** The round button that adds a transaction, at the thumb's end of the screen. */
export function AddButton({ category, kind }: { category?: string; kind?: "expense" | "income" }) {
  const theme = useTheme();
  const router = useRouter();
  return (
    <Floating style={{ width: DOCK_HEIGHT }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.editor_title_new()}
        onPress={() => {
          tap();
          router.push({ pathname: "/transaction/[id]", params: { id: "new", category, kind } });
        }}
        style={({ pressed }) => ({
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed ? 0.5 : 1,
        })}
      >
        <Icon name="add" size={24} weight="medium" color={theme.text} />
      </Pressable>
    </Floating>
  );
}

/** Where a floating button stands on a screen without the tabs. */
export function DockCorner({ children }: { children: React.ReactNode }) {
  const bottom = useDockBottom();
  return <View style={{ position: "absolute", right: SIDE, bottom }}>{children}</View>;
}

const tabs = [
  { name: "(accounts)", href: "/", icon: "wallet", label: m.accounts_title },
  { name: "budget", href: "/budget", icon: "speedometer", label: m.nav_budget },
  { name: "analytics", href: "/analytics", icon: "pie-chart", label: m.nav_analytics },
  { name: "net-worth", href: "/net-worth", icon: "bar-chart", label: m.nav_networth },
] as const;

/** The tabs in one floating pill, and the button that adds a transaction beside it. */
export function Dock() {
  useLocale();
  const theme = useTheme();
  const router = useRouter();
  const bottom = useDockBottom();
  const segments: ReadonlyArray<string> = useSegments();
  const [width, setWidth] = useState(0);
  // a screen over the tabs has none of them in its path, and the dock keeps its place under it
  const [open, setOpen] = useState(0);
  const found = segments[0] === "(tabs)" ? tabs.findIndex((tab) => tab.name === segments[1]) : -1;
  if (found >= 0 && found !== open) {
    setOpen(found);
  }
  const each = (width - 2 * INNER) / tabs.length;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: SIDE,
        right: SIDE,
        bottom,
        flexDirection: "row",
        gap: 12,
      }}
    >
      <Floating style={{ flex: 1 }}>
        <View
          accessibilityRole="tablist"
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          style={{ flex: 1, flexDirection: "row", padding: INNER }}
        >
          {width > 0 && (
            <Animated.View
              style={{
                position: "absolute",
                top: INNER,
                bottom: INNER,
                left: INNER,
                width: each,
                borderRadius: DOCK_HEIGHT / 2,
                backgroundColor: theme.raised,
                transform: [{ translateX: open * each }],
                transitionProperty: "transform",
                transitionDuration: 260,
                transitionTimingFunction: "ease-out",
              }}
            />
          )}
          {tabs.map(({ name, href, icon, label }, index) => {
            const on = index === open;
            const color = on ? theme.text : theme.muted;
            return (
              <Pressable
                key={name}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={label()}
                onPress={() => {
                  if (on) {
                    return tapAgain();
                  }
                  tick();
                  router.navigate(href);
                }}
                style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 2 }}
              >
                <Ionicons name={icon} size={23} color={color} />
                <AppText
                  allowFontScaling={false}
                  weight="semibold"
                  fit
                  style={{ fontSize: 10, lineHeight: 12, color, paddingHorizontal: 4 }}
                >
                  {label()}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </Floating>
      <AddButton />
    </View>
  );
}
