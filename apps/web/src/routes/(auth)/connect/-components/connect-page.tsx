import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import { FieldDescription, FieldGroup } from "#/components/ui/field.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { KeepKey, usePasskeysWork } from "#/features/account-key/index.ts";
import type { NewKey } from "@aqmoney/core/connect/account-key.ts";
import { useEarlierServer } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { AccountSignIn } from "./account-sign-in.tsx";
import { JoinAccount } from "./join-account.tsx";
import { MoveAccount } from "./move-account.tsx";
import { OfferPasskey } from "./offer-passkey.tsx";
import { SavedZenMoney } from "./saved-zenmoney.tsx";
import { StartAccount } from "./start-account.tsx";
import { StepPage } from "./step-page.tsx";
import { ZenMoneySignIn } from "./zenmoney-sign-in.tsx";

const authRoute = getRouteApi("/(auth)");
const connectRoute = getRouteApi("/(auth)/connect/");
const BACKENDS = ["zenmoney", "aqmoney", "server"] as const;

/** What the sign-in leads to before the app opens. Not in the URL: a step holds the key or comes after one. */
export type Step =
  | { kind: "sign-in" }
  /** A new account was made: the reader keeps its key. */
  | { kind: "keep"; made: NewKey }
  /** Its key is kept, and a passkey may open it on the next device. */
  | { kind: "passkey"; signIn: Required<SignIn> }
  /** What `Session.openAccount` says comes first. */
  | { kind: "start" | "join"; signIn: Required<SignIn> }
  | { kind: "choose"; signIn: Required<SignIn>; zenmoneyToken: string }
  /** An account from before accounts had keys. */
  | { kind: "move"; server: string };

export function ConnectPage() {
  const [picked, onStep] = useState<Step>();
  // whoever was signed in to such an account on this device starts with moving it
  const earlier = useEarlierServer();
  const step = picked ?? (earlier === null ? undefined : { kind: "move", server: earlier });
  const onBack = () => onStep({ kind: "sign-in" });
  const passkeys = usePasskeysWork();

  switch (step?.kind) {
    case "keep":
      return (
        <StepPage title={m.key_title()} description={m.key_description()} onBack={onBack}>
          <KeepKey
            text={step.made.text}
            submit={m.lock_new_submit()}
            onSubmit={() =>
              onStep({ kind: passkeys ? "passkey" : "start", signIn: step.made.signIn })
            }
          />
        </StepPage>
      );
    case "passkey":
      return (
        <OfferPasskey
          signIn={step.signIn}
          onBack={onBack}
          onDone={() => onStep({ kind: "start", signIn: step.signIn })}
        />
      );
    case "start":
      return <StartAccount signIn={step.signIn} onBack={onBack} />;
    case "join":
      return <JoinAccount invitation={step.signIn} onBack={onBack} />;
    case "choose":
      return <SavedZenMoney {...step} onStep={onStep} onBack={onBack} />;
    case "move":
      return <MoveAccount server={step.server} onBack={onBack} />;
    default:
      return <SignInStep onStep={onStep} />;
  }
}

// Sign in: where the data is kept, ZenMoney or an AqMoney server, then that one's sign-in, then the demo as a quiet
// line. The choice is in the URL, so a reload keeps it.
function SignInStep({ onStep }: { onStep: (step: Step) => void }) {
  const { redirect: returnTo } = authRoute.useSearch();
  const { backend = "zenmoney" } = connectRoute.useSearch();
  const navigate = connectRoute.useNavigate();

  return (
    <>
      <h1 className="type-headline">{m.connect_title()}</h1>
      <FieldGroup>
        <SegmentedControl
          aria-label={m.connect_backend_label()}
          values={BACKENDS}
          value={backend}
          onValueChange={(next) =>
            void navigate({
              search: (prev) => ({ ...prev, backend: next === "zenmoney" ? undefined : next }),
              replace: true,
            })
          }
          className="w-full"
        >
          <ToggleGroupItem value="zenmoney" className="min-w-0 flex-1">
            {m.connect_backend_zenmoney()}
          </ToggleGroupItem>
          <ToggleGroupItem value="aqmoney" className="min-w-0 flex-1">
            {m.connect_backend_aqmoney()}
          </ToggleGroupItem>
          <ToggleGroupItem value="server" className="min-w-0 flex-1">
            {m.connect_backend_server()}
          </ToggleGroupItem>
        </SegmentedControl>
        {backend === "zenmoney" ? (
          <ZenMoneySignIn />
        ) : (
          <AccountSignIn key={backend} own={backend === "server"} onStep={onStep} />
        )}
        <FieldDescription className="text-center">
          {m.connect_demo_lead()}{" "}
          <Link to="/demo" search={{ redirect: returnTo }}>
            {m.connect_demo_link()}
          </Link>
        </FieldDescription>
      </FieldGroup>
    </>
  );
}
