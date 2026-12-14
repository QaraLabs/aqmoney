import { WarningIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { setupApi, type SavedSetup } from "#/shared/api/aqmoney/account.ts";
import {
  finishSignIn,
  oauthClient,
  revokeSignIn,
  type SignInPurpose,
} from "#/shared/api/aqmoney/oauth.ts";
import {
  InvalidTokenError,
  useConnect,
  useEnableMirror,
  type SignIn,
} from "#/shared/api/zenmoney/session.ts";
import { indexedDbStorage, LocalData } from "#/shared/api/zenmoney/storage.ts";
import { m } from "#/shared/i18n/messages.js";

import { aqmoneyErrorMessage, sessionErrorMessage } from "../../../-lib/error-message.ts";
import { ImportChoice } from "./import-choice.tsx";

type Step =
  | { kind: "working" }
  | { kind: "failed"; error: unknown }
  | { kind: "choose"; signIn: AqMoneyTokens }
  | { kind: "restore"; signIn: AqMoneyTokens; zenmoneyToken: string }
  | { kind: "done"; purpose: SignInPurpose };

type AqMoneyTokens = SignIn & { aqmoney: NonNullable<SignIn["aqmoney"]> };

// Back from the AqMoney server's login page: trade the code for tokens, then open the account. A
// sign-in made only to save or delete the setup does that and stops. An account with a ZenMoney
// token saved gets it back: its mirror is turned on again, or, for a ZenMoney setup, the reader
// chooses between the two. A just-created account first offers to import a ZenMoney account into
// it, or to start empty. The
// session opening sends the reader on (the connect layout), so this screen only shows progress,
// the choice, or what went wrong.
/** The ZenMoney sign-in kept on this device, as the setup to save. */
async function storedZenMoneySetup(): Promise<SavedSetup> {
  const stored = await LocalData.open(indexedDbStorage());
  if (!stored || stored.aqmoney) throw new Error("No ZenMoney sign-in on this device");
  return { backend: "zenmoney", zenmoneyToken: stored.token };
}

export function CallbackPage() {
  const connect = useConnect();
  const enableMirror = useEnableMirror();
  const [step, setStep] = useState<Step>({ kind: "working" });
  // the code works once; React's development double run must not spend it twice
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const open = async () => {
      const { server, created, tokens, purpose } = await finishSignIn(
        new URLSearchParams(location.search),
        oauthClient(location.origin),
        sessionStorage,
      );
      const signIn = {
        token: tokens.accessToken,
        aqmoney: { server, refreshToken: tokens.refreshToken, expiresAt: tokens.expiresAt },
      };
      const api = setupApi(server, { accessToken: tokens.accessToken });
      if (purpose) {
        try {
          await (purpose === "save" ? api.save(await storedZenMoneySetup()) : api.forget());
        } finally {
          revokeSignIn(server, oauthClient(location.origin).clientId, tokens.refreshToken);
        }
        setStep({ kind: "done", purpose });
        return;
      }
      if (created) return setStep({ kind: "choose", signIn });
      // an older server, or one out of reach for this call, has nothing to restore
      const setup = await api.read().catch(() => null);
      if (!setup) return connect.mutate(signIn);
      const { backend, zenmoneyToken } = setup;
      if (backend === "zenmoney") return setStep({ kind: "restore", signIn, zenmoneyToken });
      await connect.mutateAsync(signIn);
      await enableMirror
        .mutateAsync(zenmoneyToken)
        .catch(() => toast.add({ title: m.setup_mirror_failed(), type: "error" }));
    };
    // a connect that fails shows from the mutation
    open().catch((error: unknown) => {
      if (!(error instanceof InvalidTokenError)) setStep({ kind: "failed", error });
    });
  }, [connect, enableMirror]);

  if (step.kind === "choose") return <ImportChoice signIn={step.signIn} />;
  if (step.kind === "done") {
    return (
      <>
        <p role="status">{step.purpose === "save" ? m.setup_saved() : m.setup_forgotten()}</p>
        {/* a full load: it reopens the ZenMoney sign-in kept on this device */}
        <Button size="lg" render={<a href="/settings" />} nativeButton={false}>
          {m.setup_back()}
        </Button>
      </>
    );
  }
  if (step.kind === "restore" && !connect.isPending && !connect.error) {
    const { signIn, zenmoneyToken } = step;
    return (
      <>
        <h1 className="type-headline">{m.setup_restore_title()}</h1>
        <p className="text-muted-foreground">{m.setup_restore_description()}</p>
        <div className="flex flex-col gap-3">
          <Button
            size="lg"
            onClick={() =>
              void connect.mutateAsync({ token: zenmoneyToken }).then(
                // only ZenMoney is open now: the AqMoney sign-in was for reading the setup
                () =>
                  revokeSignIn(
                    signIn.aqmoney.server,
                    oauthClient(location.origin).clientId,
                    signIn.aqmoney.refreshToken,
                  ),
                () => {},
              )
            }
          >
            {m.setup_restore_zenmoney()}
          </Button>
          <Button variant="outline" size="lg" onClick={() => connect.mutate(signIn)}>
            {m.setup_restore_aqmoney()}
          </Button>
        </div>
      </>
    );
  }
  const error = step.kind === "failed" ? step.error : connect.error;
  if (!error) {
    return (
      <p className="flex items-center gap-2 text-muted-foreground" role="status">
        <Spinner />
        {step.kind !== "failed" && connect.isPending ? m.connect_submitting() : m.callback_title()}
      </p>
    );
  }
  return (
    <>
      <Alert variant="destructive" role="alert">
        <WarningIcon />
        <AlertTitle>{m.connect_failed()}</AlertTitle>
        <AlertDescription>
          {error instanceof InvalidTokenError
            ? sessionErrorMessage(error)
            : aqmoneyErrorMessage(error)}
        </AlertDescription>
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
