import { useEffect, useEffectEvent } from "react";

/** In place of an editor whose row is not there (an old link, or one deleted meanwhile): it closes. */
export function Gone({ onClose }: { onClose: () => void }) {
  const close = useEffectEvent(onClose);
  useEffect(() => close(), []);
  return null;
}
