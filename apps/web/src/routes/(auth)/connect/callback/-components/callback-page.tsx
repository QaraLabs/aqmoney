import { WarningIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { finishSignIn, oauthClient } from "#/shared/api/aqmoney/oauth.ts";
import { useConnect, type SignIn } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { aqmoneyErrorMessage } from "../../../-lib/error-message.ts";
import { ImportChoice } from "./import-choice.tsx";

type Step =
  | { kind: "working" }
  | { kind: "failed"; error: unknown }
  | { kind: "choose"; signIn: SignIn & { aqmoney: NonNullable<SignIn["aqmoney"]> } };

// Back from the AqMoney server's login page: trade the code for tokens, then open the account. A
// just-created account first offers to import a ZenMoney account into it, or to start empty. The
// session opening sends the reader on (the connect layout), so this screen only shows progress,
// the choice, or what went wrong.
export function CallbackPage() {
  const connect = useConnect();
  const [step, setStep] = useState<Step>({ kind: "working" });
  // the code works once; React's development double run must not spend it twice
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    finishSignIn(
      new URLSearchParams(location.search),
      oauthClient(location.origin),
      sessionStorage,
    ).then(
      ({ server, created, tokens }) => {
        const signIn = {
          token: tokens.accessToken,
          aqmoney: { server, refreshToken: tokens.refreshToken, expiresAt: tokens.expiresAt },
        };
        if (created) setStep({ kind: "choose", signIn });
        else connect.mutate(signIn);
      },
      (error: unknown) => setStep({ kind: "failed", error }),
    );
  }, [connect]);

  if (step.kind === "choose") return <ImportChoice signIn={step.signIn} />;
  const error = step.kind === "failed" ? step.error : connect.error;
  if (!error) {
    return (
      <p className="flex items-center gap-2 text-muted-foreground" role="status">
        <Spinner />
        {step.kind === "working" && connect.isPending ? m.connect_submitting() : m.callback_title()}
      </p>
    );
  }
  return (
    <>
      <Alert variant="destructive" role="alert">
        <WarningIcon />
        <AlertTitle>{m.connect_failed()}</AlertTitle>
        <AlertDescription>{aqmoneyErrorMessage(error)}</AlertDescription>
      </Alert>
      <Button
        size="lg"
        render={<Link to="/connect" search={{ backend: "aqmoney" }} replace />}
        nativeButton={false}
      >
        {m.callback_back()}
      </Button>
    </>
  );
}
