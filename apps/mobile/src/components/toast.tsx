import { createAtom, useSelector } from "@tanstack/react-store";
import { useEffect } from "react";
import { AccessibilityInfo, Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { refused, succeeded } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";

import { Icon } from "./icon.tsx";
import { AppText } from "./text.tsx";

// What happened after a save or a delete, over whatever is on screen, sheets too. One at a time: a new one takes
// the old one's place.

interface Toast {
  readonly title: string;
  readonly description?: string;
  readonly tone?: "plain" | "success" | "error";
  readonly action?: { readonly label: string; readonly run: () => void };
}

const toastAtom = createAtom<(Toast & { readonly id: number }) | null>(null);
let count = 0;

export function clearToast() {
  toastAtom.set(null);
}

export function showToast(toast: Toast) {
  count += 1;
  toastAtom.set({ ...toast, id: count });
  if (toast.tone === "error") {
    refused();
  } else if (toast.tone === "success") {
    succeeded();
  }
  AccessibilityInfo.announceForAccessibility(
    [toast.title, toast.description].filter(Boolean).join(". "),
  );
}

/**
 * Says so when the server refuses a save. By then the form that sent it is closed, and TanStack Query drops the
 * callbacks given to `mutate` with the component, so this follows the promise instead.
 */
export const undoneIfRefused = (saving: Promise<unknown>, title: string) =>
  void saving.catch(() => showUndone(title));

/** A save that did not hold: what was on the screen is back as it was. */
export const showUndone = (title: string) =>
  showToast({ title, description: m.editor_undone(), tone: "error" });

export function Toaster() {
  const toast = useSelector(toastAtom);
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const id = toast?.id;
  const long = toast?.action !== undefined || toast?.tone === "error";
  useEffect(() => {
    if (id === undefined) {
      return;
    }
    const timer = setTimeout(() => toastAtom.set(null), long ? 6000 : 3000);
    return () => clearTimeout(timer);
  }, [id, long]);
  if (!toast) {
    return null;
  }
  return (
    <FullWindowOverlay>
      <View
        pointerEvents="box-none"
        style={{ flex: 1, justifyContent: "flex-end", paddingBottom: insets.bottom + 72 }}
      >
        <Animated.View
          key={toast.id}
          entering={FadeInDown.duration(180)}
          exiting={FadeOutDown.duration(140)}
          style={{ paddingHorizontal: 16 }}
        >
          <Pressable
            // so VoiceOver reaches the action inside
            accessible={false}
            onPress={() => toastAtom.set(null)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              minHeight: 52,
              paddingLeft: 16,
              paddingRight: toast.action ? 6 : 16,
              paddingVertical: 8,
              borderRadius: 18,
              borderCurve: "continuous",
              backgroundColor: theme.primary,
            }}
          >
            {toast.tone === "error" && (
              <Icon name="alert-circle" size={20} color={theme.dark ? "#d93f36" : "#f2685f"} />
            )}
            <View style={{ flex: 1 }}>
              <AppText size="label" weight="medium" tone="onPrimary">
                {toast.title}
              </AppText>
              {toast.description && (
                <AppText size="label" tone="onPrimary" style={{ opacity: 0.7 }}>
                  {toast.description}
                </AppText>
              )}
            </View>
            {toast.action && (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  toast.action?.run();
                  toastAtom.set(null);
                }}
                style={({ pressed }) => ({
                  minHeight: 44,
                  justifyContent: "center",
                  paddingHorizontal: 12,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <AppText size="label" weight="semibold" tone="onPrimary">
                  {toast.action.label}
                </AppText>
              </Pressable>
            )}
          </Pressable>
        </Animated.View>
      </View>
    </FullWindowOverlay>
  );
}
