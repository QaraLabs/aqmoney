import { useState } from "react";
import { IoEye, IoWarning } from "react-icons/io5";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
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
import { useOnHidden } from "#/lib/use-on-hidden.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { useAccountKey, useReplaceAccountKey } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { KeyView } from "./key-view.tsx";
import { offerSpareKey } from "./spare-key.tsx";

// Settings, Account (DESIGN.md, Account key): the key, to open the account on another device, and another one in its place.
// Both ask who is there first.
export function AccountKeyCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.account_key()}</CardTitle>
        <CardDescription>{m.account_key_warning()}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-3">
        <ShowKey />
        <ReplaceKey />
      </CardContent>
    </Card>
  );
}

export function ShowKey() {
  const [open, setOpen] = useState(false);
  useOnHidden(() => setOpen(false));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="secondary" className="max-sm:w-full" />}>
        <IoEye data-icon="inline-start" />
        {m.account_key_show()}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.account_key()}</DialogTitle>
          <DialogDescription>{m.account_key_warning()}</DialogDescription>
        </DialogHeader>
        <ConfirmReader>
          <StoredKey />
        </ConfirmReader>
      </DialogContent>
    </Dialog>
  );
}

function StoredKey() {
  const { data, isError } = useAccountKey();
  if (isError || data === null) {
    return <p className="text-destructive">{m.account_key_read_failed()}</p>;
  }
  return data === undefined ? null : <KeyView text={data} />;
}

function ReplaceKey() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="secondary" className="max-sm:w-full" />}>
        {m.key_replace()}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.key_replace()}</DialogTitle>
          <DialogDescription>{m.key_replace_description()}</DialogDescription>
        </DialogHeader>
        <ConfirmReader>
          <NewKey onDone={() => setOpen(false)} />
        </ConfirmReader>
      </DialogContent>
    </Dialog>
  );
}

function NewKey({ onDone }: { onDone: () => void }) {
  const replace = useReplaceAccountKey();
  return (
    <>
      {replace.error && (
        <Alert variant="destructive" role="alert">
          <IoWarning />
          <AlertTitle>{m.key_replace_failed()}</AlertTitle>
          <AlertDescription>{aqmoneyErrorMessage(replace.error)}</AlertDescription>
        </Alert>
      )}
      <Button
        size="lg"
        disabled={replace.isPending}
        onClick={() =>
          // the account opens anew with the key, and this dialog may be gone by then
          void replace.mutateAsync().then(
            () => {
              onDone();
              offerSpareKey();
            },
            () => {},
          )
        }
      >
        {replace.isPending && <Spinner data-icon="inline-start" />}
        {m.key_replace()}
      </Button>
    </>
  );
}
