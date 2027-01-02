import { Button } from "#/components/ui/button.tsx";
import { AddPasskey } from "#/features/account-key/index.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { StepPage } from "./step-page.tsx";

/** For a new account whose key is saved: a passkey, so that the next device needs no key. */
export function OfferPasskey({
  signIn,
  onBack,
  onDone,
}: {
  signIn: Required<SignIn>;
  onBack: () => void;
  onDone: () => void;
}) {
  return (
    <StepPage title={m.passkey_offer_title()} description={m.passkey_description()} onBack={onBack}>
      <div className="flex flex-col gap-3">
        <AddPasskey signIn={signIn} onAdded={onDone} />
        <Button variant="outline" size="lg" onClick={onDone}>
          {m.passkey_offer_later()}
        </Button>
      </div>
    </StepPage>
  );
}
