// Whether someone is using the app, in any of its tabs: what keeps it from locking itself.

const TOUCHES = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
const CHANNEL = "aqmoney-activity";
/** How often one tab tells the others. */
const TELL_MS = 5000;

export function onActivity(seen: () => void): () => void {
  const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
  let told = 0;
  const touched = () => {
    seen();
    const now = Date.now();
    if (now - told >= TELL_MS) {
      told = now;
      channel?.postMessage(null);
    }
  };
  channel?.addEventListener("message", seen);
  for (const touch of TOUCHES) {
    window.addEventListener(touch, touched, { passive: true, capture: true });
  }
  return () => {
    channel?.close();
    for (const touch of TOUCHES) {
      window.removeEventListener(touch, touched, { capture: true });
    }
  };
}
