import "#/platform/index.ts";

import { QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { hide as hideSplash, preventAutoHideAsync } from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { setBackgroundColorAsync } from "expo-system-ui";
import { useEffect, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { PaymentInbox } from "#/automation/inbox.tsx";
import { navigationBar } from "#/components/screen.tsx";
import { Toaster } from "#/components/toast.tsx";
import { SpareKey } from "#/connect/spare-key.tsx";
import { queryClient } from "#/lib/query-client.ts";
import { useApplyTheme, useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";
import { LockOverlay } from "#/lock/lock-overlay.tsx";
import { sweepExports } from "#/settings/export-file.ts";

void preventAutoHideAsync();
sweepExports();

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <App />
        <PaymentInbox />
        <Toaster />
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

function App() {
  useApplyTheme();
  useLocale();
  const theme = useTheme();
  const session = useSession();
  const ready = session !== "loading";
  const isOpen = session === "ready" || session === "expired" || session === "demo";
  // Once the app has been opened in this run, locking keeps the navigation stack mounted underneath
  // `LockOverlay` so sheets and modals stay in place when the reader unlocks.
  const [keptOpen, setKeptOpen] = useState(false);
  if (isOpen && !keptOpen) {
    setKeptOpen(true);
  } else if ((session === "empty" || session === "unprotected") && keptOpen) {
    setKeptOpen(false);
  }
  useEffect(() => {
    if (ready) {
      hideSplash();
    }
  }, [ready]);
  useEffect(() => {
    void setBackgroundColorAsync(theme.background);
  }, [theme]);
  if (!ready) {
    return null;
  }
  const open = isOpen || (keptOpen && session === "locked");
  const sheet = {
    presentation: "formSheet",
    sheetGrabberVisible: true,
    contentStyle: { backgroundColor: theme.sheet },
  } as const;
  const keypadSheet = {
    sheetGrabberVisible: false,
    sheetAllowedDetents: "fitToContents",
    // the keypad goes on down to the edge
    contentStyle: { backgroundColor: theme.keyboard },
  } as const;
  const bar = navigationBar(theme);
  return (
    // the system's bars take light or dark from here
    <ThemeProvider value={theme.dark ? DarkTheme : DefaultTheme}>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.background },
        }}
      >
        <Stack.Protected guard={open}>
          {/* VoiceOver reads it on the way back from a screen over the tabs */}
          <Stack.Screen name="(tabs)" options={{ title: m.nav_back() }} />
          <Stack.Screen name="transaction/[id]" options={{ presentation: "modal" }} />
          <Stack.Screen name="plan/[id]" options={{ presentation: "modal" }} />
          <Stack.Screen name="account/[id]" options={{ presentation: "modal" }} />
          <Stack.Screen name="account/new" options={{ presentation: "modal" }} />
          <Stack.Screen name="split" options={{ presentation: "modal" }} />
          <Stack.Screen name="what-if/[id]" options={{ presentation: "modal" }} />
          <Stack.Screen name="event/edit" options={{ presentation: "modal" }} />
          <Stack.Screen name="schedule" options={bar} />
          <Stack.Screen name="net-worth/[group]" options={bar} />
          <Stack.Screen name="unplanned" options={bar} />
          <Stack.Screen name="projections" options={bar} />
          <Stack.Screen name="subscriptions" options={bar} />
          <Stack.Screen name="events" options={bar} />
          <Stack.Screen name="event/[id]" options={bar} />
          <Stack.Screen name="settings" options={{ presentation: "modal" }} />
          <Stack.Screen name="reconnect" options={{ presentation: "modal" }} />
          <Stack.Screen name="limit" options={{ ...sheet, ...keypadSheet }} />
          <Stack.Screen name="balance/[id]" options={{ ...sheet, ...keypadSheet }} />
          <Stack.Screen name="runway" options={{ ...sheet, ...keypadSheet }} />
          <Stack.Screen name="limits" options={{ presentation: "modal" }} />
          <Stack.Screen name="accounts" options={{ ...sheet, sheetAllowedDetents: [0.65, 1] }} />
          <Stack.Screen name="spending" options={{ ...sheet, sheetAllowedDetents: [0.65, 1] }} />
          <Stack.Screen name="regular" options={{ ...sheet, sheetAllowedDetents: [0.65, 1] }} />
          <Stack.Screen
            name="subscription"
            options={{ ...sheet, sheetAllowedDetents: [0.65, 1] }}
          />
          <Stack.Screen
            name="period"
            options={{ ...sheet, sheetAllowedDetents: "fitToContents" }}
          />
        </Stack.Protected>
        <Stack.Protected guard={!open && session === "locked"}>
          <Stack.Screen name="lock" options={{ animation: "fade" }} />
        </Stack.Protected>
        <Stack.Protected guard={!open && session === "unprotected"}>
          <Stack.Screen name="protect" options={{ animation: "fade" }} />
        </Stack.Protected>
        <Stack.Protected guard={!open && session === "empty"}>
          <Stack.Screen name="connect" options={{ animation: "fade" }} />
        </Stack.Protected>
      </Stack>
      <SpareKey />
      <LockOverlay keptOpen={keptOpen} />
    </ThemeProvider>
  );
}
