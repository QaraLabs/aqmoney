import { useMutation } from "@tanstack/react-query";

import { useConnect, useReopenSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";

import { resetView } from "#/lib/view.ts";

export type OpenAccount = ReturnType<typeof useOpenAccount>;
type SignIn = Parameters<ReturnType<typeof useConnect>["mutateAsync"]>[0];

/** Opens an account and leaves the sign-in. One that fails to open leaves the account already on the phone in place. */
export function useOpenAccount(onOpened: (() => void) | undefined) {
  const connect = useConnect();
  const reopen = useReopenSession();
  return useMutation({
    mutationFn: async (signIn: SignIn) => {
      try {
        await connect.mutateAsync(signIn);
      } catch (error) {
        await reopen();
        throw error;
      }
      resetView();
      onOpened?.();
    },
  });
}
