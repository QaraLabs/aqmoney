import { IoWarning } from "react-icons/io5";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { aqmoneyErrorMessage, sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { useConnect, useOpenAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { Step } from "./connect-page.tsx";
import { StepPage } from "./step-page.tsx";

/** The account keeps the ZenMoney token of a reader of ZenMoney: they open that, or the account itself. */
export function SavedZenMoney({
  signIn,
  zenmoneyToken,
  onStep,
  onBack,
}: {
  signIn: Required<SignIn>;
  zenmoneyToken: string;
  onStep: (step: Step) => void;
  onBack: () => void;
}) {
  const zenmoney = useConnect();
  const aqmoney = useOpenAccount();
  const busy = zenmoney.isPending || aqmoney.isPending;
  const failure = zenmoney.error
    ? sessionErrorMessage(zenmoney.error)
    : aqmoney.error && aqmoneyErrorMessage(aqmoney.error);
  return (
    <StepPage
      title={m.setup_restore_title()}
      description={m.setup_restore_description()}
      onBack={onBack}
    >
      {failure && (
        <Alert variant="destructive" role="alert">
          <IoWarning />
          <AlertTitle>{m.connect_failed()}</AlertTitle>
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-3">
        <Button
          size="lg"
          disabled={busy}
          onClick={() =>
            zenmoney.mutate({
              token: zenmoneyToken,
              link: { server: signIn.server, key: signIn.token },
            })
          }
        >
          {zenmoney.isPending && <Spinner data-icon="inline-start" />}
          {m.setup_restore_zenmoney()}
        </Button>
        <Button
          variant="outline"
          size="lg"
          disabled={busy}
          onClick={() =>
            aqmoney.mutate(
              { ...signIn, anyway: true },
              {
                onSuccess: ({ next }) => {
                  if (next === "start") {
                    onStep({ kind: next, server: signIn.server, signIn });
                  }
                },
              },
            )
          }
        >
          {aqmoney.isPending && <Spinner data-icon="inline-start" />}
          {m.setup_restore_aqmoney()}
        </Button>
      </div>
    </StepPage>
  );
}
