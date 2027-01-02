import { useMutation } from "@tanstack/react-query";

import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { offerSpareKey } from "#/features/account-key/index.ts";
import { reachServer } from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import { useOpenAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { Enrolled } from "@aqmoney/core/shared/lock/device-lock.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { Step } from "./connect-page.tsx";
import { SignInFailed } from "./sign-in-failed.tsx";
import { StepPage } from "./step-page.tsx";

/** Opens the account of a key, or goes to what comes before that. `lock` opens the app on this device from then on. */
export function useEnter(onStep: (step: Step) => void) {
  const open = useOpenAccount();
  return async (signIn: Required<SignIn>, lock?: Enrolled): Promise<void> => {
    await reachServer(signIn.server);
    const opened = await open.mutateAsync({ ...signIn, lock });
    if (opened.next === "choose") {
      onStep({ kind: "choose", signIn, zenmoneyToken: opened.zenmoneyToken });
    } else if (opened.next === "start") {
      onStep({ kind: "start", server: signIn.server, signIn });
    } else {
      if (opened.invited) {
        offerSpareKey();
      }
      if (opened.mirrorOff) {
        toast.add({ title: m.setup_mirror_failed(), type: "error" });
      }
    }
  };
}

/** A link with a key in it: anyone can have sent it, so nothing opens before the reader says so. */
export function OpenLink({
  signIn,
  onStep,
  onBack,
}: {
  signIn: Required<SignIn>;
  onStep: (step: Step) => void;
  onBack: () => void;
}) {
  const enter = useEnter(onStep);
  const open = useMutation({ mutationFn: () => enter(signIn) });
  return (
    <StepPage title={m.link_title()} description={m.link_description()} onBack={onBack}>
      <SignInFailed error={open.error} />
      <Button size="lg" disabled={open.isPending} onClick={() => open.mutate()}>
        {open.isPending && <Spinner data-icon="inline-start" />}
        {open.isPending ? m.connect_submitting() : m.link_submit()}
      </Button>
    </StepPage>
  );
}
