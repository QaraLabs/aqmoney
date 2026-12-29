import { useHydrated, useRouter } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useRef } from "react";

import { qaraAqsha } from "@aqmoney/core/lib/device-preferences.ts";
import { appName } from "#/lib/document-title.ts";

export function useAppNameToggle() {
  const router = useRouter();
  // The first render must match the landing page sent by the worker.
  const hydrated = useHydrated();
  const qara = useSelector(qaraAqsha.atom);
  const enabled = hydrated && qara;
  const taps = useRef({ count: 0, last: 0 });

  function tap() {
    const now = performance.now();
    const sequence = taps.current;
    if (now - sequence.last > 800) {
      sequence.count = 0;
    }
    sequence.last = now;
    sequence.count += 1;
    if (sequence.count === 7) {
      sequence.count = 0;
      qaraAqsha.set(!enabled);
      // Recompute the current route's tab title along with the visible name.
      void router.invalidate();
    }
  }

  return { name: appName(enabled), enabled, tap };
}
