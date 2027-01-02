import { useEffect, useEffectEvent } from "react";

/** Calls `hide` when the reader leaves the tab, so that a secret is not on screen when they come back elsewhere. */
export function useOnHidden(hide: () => void): void {
  const hidden = useEffectEvent(hide);
  useEffect(() => {
    const changed = () => {
      if (document.visibilityState === "hidden") {
        hidden();
      }
    };
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
}
