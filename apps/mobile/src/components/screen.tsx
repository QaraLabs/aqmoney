import { Stack } from "expo-router";
import type { NativeStackHeaderItem, NativeStackNavigationOptions } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { Activity, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { RowsHeld } from "@aqmoney/core/shared/api/zenmoney/rows.ts";

import { GLASS, useTheme } from "#/lib/theme.ts";
import type { Theme } from "#/lib/theme.ts";
import { useOpenTab, useTapAgain } from "#/lib/view.ts";
import type { Tab } from "#/lib/view.ts";

import { DOCK_HEIGHT } from "./dock.tsx";
import { PaymentsBanner } from "#/automation/inbox.tsx";
import { SessionBanner } from "./session-banner.tsx";
import { SyncLine } from "./sync-line.tsx";

/** The system's navigation bar: what is under it scrolls beneath. */
export const navigationBar = (theme: Theme): NativeStackNavigationOptions => ({
  headerShown: true,
  headerTransparent: true,
  // iOS 26 draws its bars in glass by itself; before it, the bar is the system's blur
  headerBlurEffect: GLASS ? undefined : "systemChromeMaterial",
  headerShadowVisible: false,
  headerTintColor: theme.text,
  headerBackButtonDisplayMode: "minimal",
  contentStyle: { backgroundColor: theme.background },
});

/** A list ends far enough up to clear what floats over it. */
export const LIST_END = DOCK_HEIGHT + 24;

/** One of the tab bar's places: a stack of its own, so each has the system's bar over it. */
export function TabStack() {
  const theme = useTheme();
  return <Stack screenOptions={navigationBar(theme)} />;
}

/** What stands over every tab's content: whose figures these are, and whether they may be behind. */
export function Notices() {
  return (
    <>
      <SessionBanner />
      <PaymentsBanner />
      <SyncLine />
    </>
  );
}

/**
 * A tab whose figures take long to work out. The system draws every tab at launch and keeps them all, so until it is
 * first opened this one is drawn when nothing else is going on, and later it stands still while another tab is open.
 * It is not hidden again then: a scroll view that was comes back moved by the height of the bar.
 */
export function TabFigures({ tab, children }: { tab: Tab; children: React.ReactNode }) {
  const open = useOpenTab() === tab;
  const [opened, setOpened] = useState(open);
  if (open && !opened) {
    setOpened(true);
  }
  return (
    <Activity mode={open || opened ? "visible" : "hidden"}>
      <RowsHeld value={!open}>{children}</RowsHeld>
    </Activity>
  );
}

/** One of the tab bar's screens that scrolls as a whole. */
export function TabPage({ children }: { children: React.ReactNode }) {
  const { top } = useSafeAreaInsets();
  // a screen without a bar starts under the clock
  const bar = Math.max(useHeaderHeight(), top);
  const scroll = useRef<ScrollView>(null);
  useTapAgain(() => scroll.current?.scrollTo({ y: -bar }));
  return (
    <ScrollView ref={scroll} contentInsetAdjustmentBehavior="automatic" scrollToOverflowEnabled>
      <Notices />
      {children}
      <View style={{ height: LIST_END }} />
    </ScrollView>
  );
}

/** Under the clock of a screen without a bar: what scrolls there fades out before it reaches the time. */
export function ClockFade() {
  const theme = useTheme();
  const { top } = useSafeAreaInsets();
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: top + 10,
        experimental_backgroundImage: `linear-gradient(${theme.background} 65%, ${theme.background}00)`,
      }}
    />
  );
}

/** A screen opened over the bar's: its name in the system's bar, with the way back, and what it does. */
export function StackScreen({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReadonlyArray<NativeStackHeaderItem>;
  children: React.ReactNode;
}) {
  return (
    <>
      <Stack.Screen
        options={{ title, unstable_headerRightItems: actions && (() => [...actions]) }}
      />
      {children}
    </>
  );
}
