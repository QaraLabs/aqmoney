import { IoWarning } from "react-icons/io5";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { homePage } from "@aqmoney/core/lib/device-preferences.ts";
import { startDemo } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";

// The demo's link: opening it starts the demo and goes where the reader was headed, their home
// page by default. It has no screen of its own. Under the connect layout, so a reader with a stored
// token or the demo already on is sent to the app instead, and a shared link never replaces an
// open session.
export const Route = createFileRoute("/(auth)/demo/")({
  head: () => ({ meta: [{ title: `${m.connect_demo()} · ${m.app_name()}` }] }),
  beforeLoad: async ({ context, search }) => {
    await startDemo(context.queryClient);
    redirect({ href: search.redirect ?? homePage.atom.get(), replace: true, throw: true });
  },
  errorComponent: DemoFailed,
});

function DemoFailed({ error }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <>
      <Alert variant="destructive" role="alert">
        <IoWarning />
        <AlertTitle>{m.demo_failed()}</AlertTitle>
        <AlertDescription>{sessionErrorMessage(error)}</AlertDescription>
      </Alert>
      <Button size="lg" onClick={() => void router.invalidate()}>
        {m.demo_retry()}
      </Button>
    </>
  );
}
