// The app's lock for the screens: choosing its password, opening it, and its settings.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useCallback, useEffect, useRef } from "react";

import { lockAfter } from "#/lib/device-preferences.ts";
import { platform } from "#/platform.ts";
import { lockKeys } from "#/shared/api/zenmoney/keys.ts";
import { sessionFor, useSession } from "#/shared/api/zenmoney/session.ts";

import { watchIdle } from "./idle.ts";

const useAppSession = () => sessionFor(useQueryClient());

/**
 * Runs a password-bearing mutation without ever placing the password into React Query's mutation cache (`variables`).
 * The input is handed across synchronously via a ref and cleared before the async call settles.
 */
function useSecretMutation<TInput, TTag, TResult>(
  run: (input: TInput) => Promise<TResult>,
  tag: (input: TInput) => TTag,
) {
  const pending = useRef<{ readonly value: TInput } | undefined>(undefined);
  const mutation = useMutation<TResult, Error, TTag>({
    gcTime: 0,
    networkMode: "always", // here and below: this device only, with a network or without
    mutationFn: () => {
      const box = pending.current;
      pending.current = undefined;
      if (!box) {
        return Promise.reject(new Error("Missing mutation input"));
      }
      return run(box.value);
    },
  });
  const { mutate: rawMutate, mutateAsync: rawMutateAsync } = mutation;
  const mutate = useCallback(
    (input: TInput, options?: Parameters<typeof rawMutate>[1]) => {
      pending.current = { value: input };
      rawMutate(tag(input), options);
    },
    [rawMutate, tag],
  );
  const mutateAsync = useCallback(
    (input: TInput, options?: Parameters<typeof rawMutateAsync>[1]) => {
      pending.current = { value: input };
      return rawMutateAsync(tag(input), options);
    },
    [rawMutateAsync, tag],
  );
  return { ...mutation, mutate, mutateAsync };
}

const noTag = () => undefined;
const unlockTag = (password: string | undefined) =>
  password === undefined ? undefined : "password";

/** Makes a password this device's, and a face or a finger too if asked, and opens the app; see `Session.protect`. */
export function useProtect() {
  const session = useAppSession();
  return useSecretMutation(
    ({ password, biometrics }: { password: string; biometrics: boolean }) =>
      session.protect(password, biometrics),
    noTag,
  );
}

/** Opens the app with its password or, without one, with a face or a finger. Resolves false when it was not right. */
export function useUnlock() {
  const session = useAppSession();
  return useSecretMutation((password: string | undefined) => session.unlock(password), unlockTag);
}

/** Asks who is there while the app is open, in the same two ways. Resolves false when it was not right. */
export function useConfirmReader() {
  const { device } = useAppSession();
  return useSecretMutation((password: string | undefined) => device.confirm(password), unlockTag);
}

/** Locks the app in every tab. */
export function useLockNow() {
  const session = useAppSession();
  return useMutation({ mutationFn: () => session.lock(), networkMode: "always" });
}

/** Locks this tab alone, for one that was left: the others know for themselves whether they were. */
export function useLockHere(): () => void {
  const session = useAppSession();
  return useCallback(() => void session.lock(false), [session]);
}

/** Calls `lock` once the open app was left alone for as long as the reader allows. */
export function useAutoLock(lock: () => void): void {
  const state = useSession();
  const minutes = useSelector(lockAfter.atom);
  const open = state === "ready" || state === "expired";
  useEffect(() => (open ? watchIdle(minutes, lock, platform) : undefined), [open, minutes, lock]);
}

/** Whether this device can ask for a face or a finger, and whether it does. */
export function useBiometrics() {
  const session = useAppSession();
  return useQuery({
    queryKey: lockKeys.biometrics(),
    queryFn: () => session.device.biometricsState(),
    networkMode: "always",
  });
}

export function useSetBiometrics() {
  const client = useQueryClient();
  const session = useAppSession();
  return useMutation({
    mutationFn: (on: boolean) => session.device.setBiometrics(on),
    networkMode: "always",
    onSettled: () => client.invalidateQueries({ queryKey: lockKeys.biometrics() }),
  });
}

/** Resolves false when `current` is not the password. */
export function useChangePassword() {
  const session = useAppSession();
  return useSecretMutation(
    ({ current, next }: { current: string; next: string }) =>
      session.device.changePassword(current, next),
    noTag,
  );
}

/** How many saves wait here for the server, as far as can be told while the app is locked. */
export function useUnsent() {
  const session = useAppSession();
  return useQuery({
    queryKey: lockKeys.unsent(),
    queryFn: () => session.device.unsent(),
    networkMode: "always",
  });
}
