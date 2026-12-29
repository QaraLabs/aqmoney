import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useMediaQuery } from "#/hooks/use-media-query.ts";

const DURATION = 420;

/**
 * Figures that glide to where they are asked to be (DESIGN.md, Motion): the current ones, easing towards
 * `target` over 420ms, from wherever they are if it changes on the way. At once under reduced motion.
 */
export function useGlide<T extends Readonly<Record<string, number>>>(
  target: T,
  mix: (from: T, to: T, progress: number) => T,
): T {
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [shown, setShown] = useState(target);
  const current = useRef(target);
  const mixed = useEffectEvent(mix);
  const begin = useEffectEvent(() => ({ from: current.current, to: target }));
  const key = Object.values(target).join(" ");
  useEffect(() => {
    const { from, to } = begin();
    const put = (next: T) => {
      current.current = next;
      setShown(next);
    };
    if (still) {
      put(to);
      return;
    }
    if (Object.keys(to).every((name) => from[name] === to[name])) {
      put(to);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress = Math.min(Math.max((now - start) / DURATION, 0), 1);
      put(progress === 1 ? to : mixed(from, to, 1 - (1 - progress) ** 3));
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [key, still]);
  return shown;
}
