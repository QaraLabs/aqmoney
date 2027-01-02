import { MutationObserver, onlineManager } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { createQueryClient } from "./query-client.ts";

afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
});

it("runs a mutation while offline, so a save reaches the outbox", async () => {
  onlineManager.setOnline(false);
  const queryClient = createQueryClient();
  const mutation = queryClient
    .getMutationCache()
    .build(queryClient, { mutationFn: async () => "ran" });
  await expect(mutation.execute(undefined)).resolves.toBe("ran");
});

it("forgets what a screen gave it once the screen is gone", async () => {
  vi.useFakeTimers();
  const queryClient = createQueryClient();
  const screen = new MutationObserver(queryClient, {
    mutationFn: async (password: string) => password.length,
  });
  const leave = screen.subscribe(() => {});
  await screen.mutate("a password");
  const cache = queryClient.getMutationCache();
  expect(cache.getAll()).toHaveLength(1);
  leave();
  vi.advanceTimersByTime(1000);
  expect(cache.getAll()).toEqual([]);
});
