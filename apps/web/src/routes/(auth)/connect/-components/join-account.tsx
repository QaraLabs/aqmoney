import { useState } from "react";

import { KeepKey, useOfferPasskey } from "#/features/account-key/index.ts";
import { makeKey } from "@aqmoney/core/connect/account-key.ts";
import { useJoinAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { StepPage } from "./step-page.tsx";

/** An invitation to a shared account: whoever gave it knows it, so the reader's own key takes its place first. */
export function JoinAccount({
  invitation,
  onBack,
}: {
  invitation: Required<SignIn>;
  onBack: () => void;
}) {
  const [made] = useState(() => makeKey(invitation.server));
  const join = useJoinAccount();
  const offerPasskey = useOfferPasskey();
  return (
    <StepPage title={m.join_title()} description={m.join_description()} onBack={onBack}>
      <KeepKey
        text={made.text}
        submit={m.join_submit()}
        submitting={m.connect_submitting()}
        pending={join.isPending}
        failure={join.error ? { title: m.connect_failed(), error: join.error } : undefined}
        onSubmit={() =>
          // the account is open then, and this step is gone; a failure shows above
          void join.mutateAsync({ invitation, signIn: made.signIn }).then(offerPasskey, () => {})
        }
      />
    </StepPage>
  );
}
