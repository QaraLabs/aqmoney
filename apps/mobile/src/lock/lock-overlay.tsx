import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Keyboard, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";

import { useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useAutoLock, useLockNow } from "@aqmoney/core/shared/lock/use-lock.ts";

import { Logo } from "#/components/logo.tsx";
import { clearToast } from "#/components/toast.tsx";
import { useTheme } from "#/lib/theme.ts";

import { LockScreen } from "./lock-screen.tsx";

/**
 * Covers the whole window — tabs, modals and sheets alike — when an already-open session locks (idle timeout or
 * "Lock now") or when the app is not active (app switcher). The screens underneath stay mounted in place, and
 * VoiceOver cannot reach them while either cover is up. The demo has neither lock nor cover.
 */
export function LockOverlay({ keptOpen }: { keptOpen: boolean }) {
  const session = useSession();
  const theme = useTheme();
  const lockNow = useLockNow();
  const [locking, setLocking] = useState(false);
  const [covered, setCovered] = useState(AppState.currentState !== "active");
  const [active, setActive] = useState(AppState.currentState === "active");

  const lockAsync = lockNow.mutateAsync;
  const onIdle = useCallback(() => {
    setLocking(true);
    clearToast();
    void lockAsync()
      .catch(() => {})
      .finally(() => setLocking(false));
  }, [lockAsync]);

  useAutoLock(onIdle);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        setActive(true);
        // Clear the switcher cover in a microtask so `watchIdle`'s synchronous `onShown` callback
        // always sets `locking = true` first if the idle period elapsed while backgrounded.
        queueMicrotask(() => {
          if (AppState.currentState === "active") {
            setCovered(false);
          }
        });
      } else {
        setActive(false);
        setCovered(true);
      }
    });
    return () => subscription.remove();
  }, []);

  // Cover every non-demo screen in the app switcher (including lock/protect where passwords can be revealed).
  const showCover = session !== "demo" && covered;
  const showLock = !showCover && keptOpen && (session === "locked" || locking);
  const shown = showCover || showLock;

  const wasShown = useRef(false);
  useEffect(() => {
    if (shown && !wasShown.current) {
      Keyboard.dismiss();
    }
    wasShown.current = shown;
  }, [shown]);

  if (!shown) {
    return null;
  }

  return (
    <FullWindowOverlay unstable_accessibilityContainerViewIsModal>
      <View accessibilityViewIsModal style={{ flex: 1, backgroundColor: theme.background }}>
        {showLock ? (
          <LockScreen ready={session === "locked"} active={active} />
        ) : (
          <View
            accessible
            accessibilityLabel="AqMoney"
            style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
          >
            <Logo size={64} />
          </View>
        )}
      </View>
    </FullWindowOverlay>
  );
}
