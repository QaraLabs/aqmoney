// Notices that nobody has touched the app for a while, which is when it locks.

export interface Activity {
  /** Calls `seen` whenever the reader touches the app, in this tab or another. Returns the unsubscribe. */
  onActivity: (seen: () => void) => () => void;
  /** Calls `shown` when the app comes back to the front. */
  onShown: (shown: () => void) => () => void;
}

/** Calls `left` once `minutes` have gone by without a touch. */
export function watchIdle(minutes: number, left: () => void, activity: Activity): () => void {
  const limit = minutes * 60_000;
  let last = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const check = () => {
    clearTimeout(timer);
    const rest = last + limit - Date.now();
    if (rest > 0) {
      timer = setTimeout(check, rest);
    } else {
      left();
    }
  };
  const stops = [
    activity.onActivity(() => {
      // A laptop that slept ran no timer: the first touch after the time is up comes too late to count.
      if (Date.now() - last >= limit) {
        check();
      } else {
        last = Date.now();
      }
    }),
    activity.onShown(check),
  ];
  check();
  return () => {
    clearTimeout(timer);
    for (const stop of stops) {
      stop();
    }
  };
}
