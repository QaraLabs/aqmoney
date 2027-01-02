import { IoTrash, IoWarning } from "react-icons/io5";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { ConfirmReader } from "#/features/lock/index.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import {
  useDeleteAccount,
  useIsOwner,
  usePasskeys,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { forgetPasskeys } from "./passkeys.tsx";

// Deletes an AqMoney account for good, from its server and from this device. A member of a shared one leaves it instead:
// the account is its owner's.
export function DeleteAccount({ onDeleted }: { onDeleted: () => void }) {
  const owner = useIsOwner();
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="destructive" className="max-sm:w-full" />}>
        <IoTrash data-icon="inline-start" />
        {owner ? m.account_delete() : m.account_leave()}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{owner ? m.account_delete_title() : m.account_leave_title()}</DialogTitle>
          <DialogDescription>
            {owner ? m.account_delete_description() : m.account_leave_description()}
          </DialogDescription>
        </DialogHeader>
        <ConfirmReader>
          <Delete label={owner ? m.account_delete() : m.account_leave()} onDeleted={onDeleted} />
        </ConfirmReader>
      </DialogContent>
    </Dialog>
  );
}

function Delete({ label, onDeleted }: { label: string; onDeleted: () => void }) {
  const remove = useDeleteAccount();
  const { data: passkeys } = usePasskeys();
  return (
    <>
      {remove.error && (
        <Alert variant="destructive" role="alert">
          <IoWarning />
          <AlertTitle>{m.account_delete_failed()}</AlertTitle>
          <AlertDescription>{aqmoneyErrorMessage(remove.error)}</AlertDescription>
        </Alert>
      )}
      <Button
        variant="destructive"
        size="lg"
        disabled={remove.isPending}
        // the session ends with the account, and this dialog may be gone by then
        onClick={() =>
          void remove.mutateAsync().then(
            () => {
              void forgetPasskeys(passkeys);
              onDeleted();
            },
            () => {},
          )
        }
      >
        {remove.isPending && <Spinner data-icon="inline-start" />}
        {label}
      </Button>
    </>
  );
}
