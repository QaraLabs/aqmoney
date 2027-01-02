import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { watchIdle } from "./idle.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const MINUTE = 60_000;

function watch(minutes: number) {
  const left = vi.fn();
  const heard = { seen: () => {}, shown: () => {} };
  const stop = watchIdle(minutes, left, {
    onActivity: (seen) => {
      heard.seen = seen;
      return () => void (heard.seen = () => {});
    },
    onShown: (shown) => {
      heard.shown = shown;
      return () => void (heard.shown = () => {});
    },
  });
  return { left, stop, touch: () => heard.seen(), show: () => heard.shown() };
}

it("counts from the last touch", () => {
  const { left, touch } = watch(5);
  vi.advanceTimersByTime(4 * MINUTE);
  touch();
  vi.advanceTimersByTime(4 * MINUTE);
  expect(left).not.toHaveBeenCalled();
  vi.advanceTimersByTime(MINUTE);
  expect(left).toHaveBeenCalledOnce();
});

it("does not take the touch that wakes a sleeping computer for use", () => {
  const { left, touch } = watch(5);
  // the clock moves on, and no timer runs
  vi.setSystemTime(Date.now() + 60 * MINUTE);
  touch();
  expect(left).toHaveBeenCalledOnce();
});

it("looks at the time when the app is shown again", () => {
  const { left, show } = watch(5);
  show();
  expect(left).not.toHaveBeenCalled();
  vi.setSystemTime(Date.now() + 6 * MINUTE);
  show();
  expect(left).toHaveBeenCalledOnce();
});

it("stops", () => {
  const { left, stop, touch } = watch(1);
  stop();
  touch();
  vi.advanceTimersByTime(10 * MINUTE);
  expect(left).not.toHaveBeenCalled();
});
