import { useSyncExternalStore } from "react";

import { isoDate, monthOf } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";

/** Runs `changed` when the date may have: at the next midnight, and when the tab is shown again. */
function watchDate(changed: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = setTimeout(() => {
      changed();
      wait();
    }, midnight.getTime() - now.getTime());
  };
  wait();
  // a sleeping device runs no timers
  document.addEventListener("visibilitychange", changed);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", changed);
  };
}

const today = () => isoDate(new Date());

/** Today's local date ('YYYY-MM-DD'), which moves on in a tab left open overnight. */
export const useToday = (): string => useSyncExternalStore(watchDate, today, today);

/** The month running now, of the months that start on `startDay`. */
export const useCurrentMonth = (startDay = 1): Month => monthOf(useToday(), startDay);
