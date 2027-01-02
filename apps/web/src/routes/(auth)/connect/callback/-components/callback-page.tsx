import { IoWarning } from "react-icons/io5";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { setupApi } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { finishSignIn, oauthClient } from "@aqmoney/core/shared/api/aqmoney/oauth.ts";
import {
  InvalidTokenError,
  useConnect,
  useConnectServer,
  useEnableMirror,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { aqmoneyErrorMessage, sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { linkOf } from "@aqmoney/core/connect/server-link.ts";
import type { AqMoneySignIn } from "@aqmoney/core/connect/server-link.ts";
import { ImportChoice } from "./import-choice.tsx";

type Step =
  | { kind: "working" }
  | { kind: "failed"; error: unknown }
  | { kind: "choose"; signIn: AqMoneySignIn }
  | { kind: "restore"; signIn: AqMoneySignIn; zenmoneyToken: string };

// Back from the AqMoney server's login page: trade the code for tokens, then open the account. A
// sign-in that only connects a ZenMoney session for syncing keeps its tokens and goes back to
// Settings. An account with a ZenMoney token saved gets it back: its mirror is turned on again, or, for a ZenMoney setup, the reader
// chooses between the two. A just-created account first offers to import a ZenMoney account into
// it, or to start empty. The
// session opening sends the reader on (the connect layout), so this screen only shows progress,
// the choice, or what went wrong.
export function CallbackPage() {
  const connect = useConnect();
  const { mutateAsync: connectServer } = useConnectServer();
  const navigate = useNavigate();
  const enableMirror = useEnableMirror();
  const [step, setStep] = useState<Step>({ kind: "working" });
  // the code works once; React's development double run must not spend it twice
  const started = useRef(false);

  useEffect(() => {
    if (started.current) {
      return;
    }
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
      if (purpose) {
        // the app is locked after the way to the server and back: this waits for its password
        await connectServer(linkOf(signIn));
        return navigate({ to: "/settings", search: { section: "sync" } });
      }
      if (created) {
        return setStep({ kind: "choose", signIn });
      }
      // an older server, or one out of reach for this call, has nothing to restore
      const setup = await setupApi(server, { accessToken: tokens.accessToken })
        .read()
        .catch(() => null);
      if (!setup) {
        return connect.mutate(signIn);
      }
      const { backend, zenmoneyToken } = setup;
      if (backend === "zenmoney") {
        return setStep({ kind: "restore", signIn, zenmoneyToken });
      }
      await connect.mutateAsync(signIn);
      await enableMirror
        .mutateAsync(zenmoneyToken)
        .catch(() => toast.add({ title: m.setup_mirror_failed(), type: "error" }));
    };
    // a connect that fails shows from the mutation
    open().catch((error: unknown) => {
      if (!(error instanceof InvalidTokenError)) {
        setStep({ kind: "failed", error });
      }
    });
  }, [connect, connectServer, enableMirror, navigate]);

  if (step.kind === "choose") {
    return <ImportChoice signIn={step.signIn} />;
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
            onClick={() => connect.mutate({ token: zenmoneyToken, link: linkOf(signIn) })}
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
        <IoWarning />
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
