import { IoLogOut } from "react-icons/io5";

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
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useBackend, usePasskeys, useSignOut } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useSyncStatus } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// Signs out: deletes the sign-in and the copy of the data from this browser, behind a confirmation. The account itself
// stays as it is, and an AqMoney one opens again with a passkey or, without one, with its key alone.
export function SignOutDialog({
  className,
  onSignedOut,
}: {
  className?: string;
  onSignedOut?: () => void;
}) {
  const signOut = useSignOut();
  const { queued } = useSyncStatus();
  const passkeys = usePasskeys().data ?? [];
  const keyed = useBackend() === "aqmoney" && passkeys.length === 0;
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" className={className} />}>
        <IoLogOut data-icon="inline-start" />
        {m.sign_out()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.sign_out_title()}</AlertDialogTitle>
          <AlertDialogDescription>
            {m.sign_out_description()} {keyed && m.sign_out_key()}
          </AlertDialogDescription>
          {queued > 0 && (
            <AlertDialogDescription className="text-negative">
              {m.sign_out_unsent({ count: queued })}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={signOut.isPending}
            onClick={() =>
              signOut.mutate(undefined, {
                onSuccess: () => onSignedOut?.(),
                onError: () =>
                  toast.add({
                    title: m.sign_out_failed(),
                    description: m.auth_error_storage(),
                    type: "error",
                  }),
              })
            }
          >
            {signOut.isPending && <Spinner data-icon="inline-start" />}
            {m.sign_out()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
