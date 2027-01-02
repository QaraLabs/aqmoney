import { useState } from "react";

import { AuthLayout } from "#/components/auth-layout.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useSignOut } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { useBiometrics, useUnlock, useUnsent } from "@aqmoney/core/shared/lock/use-lock.ts";

import { UnlockForm } from "./unlock-form.tsx";

/** Once for each time the page is opened: an app that was left open and locked itself waits for a press. */
let asked = false;
const askAtOnce = () => {
  const first = !asked;
  asked = true;
  return first;
};

// What the app opens on for a reader with data here (DESIGN.md, Lock): what unlocks it, and a way out for whoever cannot.
export function LockScreen() {
  const unlock = useUnlock();
  const [auto] = useState(askAtOnce);
  // the form waits for this, and the rest of the screen with it
  if (useBiometrics().isPending) {
    return <AuthLayout>{null}</AuthLayout>;
  }
  return (
    <AuthLayout>
      <h1 className="type-headline">{m.lock_title()}</h1>
      <FieldGroup>
        <UnlockForm unlock={unlock} submit={m.lock_unlock()} auto={auto} />
        <Forgotten />
      </FieldGroup>
    </AuthLayout>
  );
}

/** Nobody can open it for the reader, so the way out is to erase what is here and sign in again. */
function Forgotten() {
  const erase = useSignOut();
  const unsent = useUnsent().data ?? 0;
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="quiet" className="self-center" />}>
        {m.lock_forgot()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.lock_forgot_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.lock_forgot_description()}</AlertDialogDescription>
          {unsent > 0 && (
            <AlertDialogDescription className="text-negative">
              {m.sign_out_unsent({ count: unsent })}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={erase.isPending}
            onClick={() =>
              erase.mutate(undefined, {
                onError: () => toast.add({ title: m.auth_error_storage(), type: "error" }),
              })
            }
          >
            {erase.isPending && <Spinner data-icon="inline-start" />}
            {m.lock_erase()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
