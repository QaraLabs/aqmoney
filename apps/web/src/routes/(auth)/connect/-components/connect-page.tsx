import { getRouteApi, Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import { FieldDescription, FieldGroup } from "#/components/ui/field.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { readSignIn } from "@aqmoney/core/connect/account-key.ts";
import { useEarlierServer } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { AccountSignIn } from "./account-sign-in.tsx";
import { MoveAccount } from "./move-account.tsx";
import { OpenLink } from "./open-link.tsx";
import { SavedZenMoney } from "./saved-zenmoney.tsx";
import { StartAccount } from "./start-account.tsx";
import { ZenMoneySignIn } from "./zenmoney-sign-in.tsx";

const authRoute = getRouteApi("/(auth)");
const connectRoute = getRouteApi("/(auth)/connect/");
const BACKENDS = ["aqmoney", "zenmoney", "server"] as const;

/** What the sign-in leads to before the app opens. Not in the URL: a step holds the key or comes after one. */
export type Step =
  | { kind: "sign-in" }
  /** The page was opened by a link with a key in it, as its QR code makes one. */
  | { kind: "link"; signIn: Required<SignIn> }
  /** What a new account on `server` has in it, or the empty one of `signIn`. */
  | { kind: "start"; server: string; signIn?: Required<SignIn> }
  | { kind: "choose"; signIn: Required<SignIn>; zenmoneyToken: string }
  /** An account from before accounts had keys. */
  | { kind: "move"; server: string };

export function ConnectPage() {
  const [picked, onStep] = useState<Step>();
  // whoever was signed in to such an account on this device starts with moving it
  const earlier = useEarlierServer();
  const step = picked ?? (earlier === null ? undefined : { kind: "move", server: earlier });
  const onBack = () => onStep({ kind: "sign-in" });
  const navigate = connectRoute.useNavigate();
  const hash = useLocation({ select: (location) => location.hash });
  const linked = readSignIn(hash);
  if (linked && !(picked?.kind === "link" && picked.signIn.token === linked.token)) {
    onStep({ kind: "link", signIn: linked });
  }
  // the key stays neither in the address nor in the history
  useEffect(() => {
    if (hash !== "") {
      void navigate({ search: (prev) => prev, hash: "", replace: true });
    }
  }, [hash, navigate]);

  switch (step?.kind) {
    case "link":
      return <OpenLink signIn={step.signIn} onStep={onStep} onBack={onBack} />;
    case "start":
      return <StartAccount server={step.server} signIn={step.signIn} onBack={onBack} />;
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
  const { backend = "aqmoney" } = connectRoute.useSearch();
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
              search: (prev) => ({ ...prev, backend: next === "aqmoney" ? undefined : next }),
              replace: true,
            })
          }
          className="w-full"
        >
          <ToggleGroupItem value="aqmoney" className="min-w-0 flex-1">
            {m.connect_backend_aqmoney()}
          </ToggleGroupItem>
          <ToggleGroupItem value="zenmoney" className="min-w-0 flex-1">
            {m.connect_backend_zenmoney()}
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
