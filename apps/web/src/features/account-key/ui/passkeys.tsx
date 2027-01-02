import { fromBase64 } from "@aqmoney/engine/vault/primitives.ts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { IoFingerPrint, IoTrash, IoWarning } from "react-icons/io5";

import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog.tsx";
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
import { toast } from "#/components/ui/toast.tsx";
import { ConfirmReader } from "#/features/lock/index.ts";
import { forgetPasskey, makeAccountPasskey, passkeysWork } from "#/lib/passkey.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import {
  useAddPasskey,
  usePasskeys,
  useRemovePasskey,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

type Listed = NonNullable<ReturnType<typeof usePasskeys>["data"]>;

/** Whether this browser can sign in with a passkey, and make one; undefined until that is known, in a moment. */
export function usePasskeysWork(): boolean | undefined {
  return useQuery({
    queryKey: ["passkeys-work"],
    queryFn: passkeysWork,
    networkMode: "always",
    staleTime: Infinity,
  }).data;
}

const credentials = (passkeys: Listed) =>
  passkeys.flatMap(({ about }) => (about ? [fromBase64(about.credential)] : []));

/**
 * For when the account is gone that these opened: this browser's password manager need not offer them again. Not when one
 * of them was only removed from it, for it may still open the app on a device.
 */
export async function forgetPasskeys(passkeys: Listed = []): Promise<void> {
  await Promise.all(credentials(passkeys).map(forgetPasskey));
}

/** Makes another passkey that opens the reader's account. Browsers want a press for it. */
function AddPasskey({ besides, onAdded }: { besides: Listed; onAdded: () => void }) {
  const save = useAddPasskey();
  const add = useMutation({
    mutationFn: async () => {
      const made = await makeAccountPasskey({ besides: credentials(besides) });
      if (!made) {
        return;
      }
      try {
        await save(made);
      } catch (error) {
        await forgetPasskey(made.id);
        throw error;
      }
      toast.add({ title: m.passkey_added(), type: "success" });
      onAdded();
    },
  });
  return (
    <>
      {add.error && (
        <Alert variant="destructive" role="alert">
          <IoWarning />
          <AlertTitle>{m.passkey_add_failed()}</AlertTitle>
          <AlertDescription>{aqmoneyErrorMessage(add.error)}</AlertDescription>
        </Alert>
      )}
      <Button size="lg" disabled={add.isPending} onClick={() => add.mutate()}>
        {add.isPending ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <IoFingerPrint data-icon="inline-start" />
        )}
        {m.passkey_add()}
      </Button>
    </>
  );
}

// Settings, Account (DESIGN.md, Account key): the passkeys that open the account key on another device. Nothing where
// the browser can make none and there is none to remove.
export function PasskeysCard() {
  const work = usePasskeysWork();
  const { data: passkeys = [], isError } = usePasskeys();
  const [adding, setAdding] = useState(false);
  if (!work && passkeys.length === 0) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.passkey_title()}</CardTitle>
        <CardDescription>{m.passkey_description()}</CardDescription>
      </CardHeader>
      {passkeys.length > 0 && (
        <div className="list-bleed flex flex-col">
          {passkeys.map((passkey) => (
            <ListedPasskey key={passkey.id} passkey={passkey} />
          ))}
        </div>
      )}
      <CardContent className="flex flex-col gap-3">
        {isError && <p className="text-destructive">{m.passkey_read_failed()}</p>}
        {work && (
          <Dialog open={adding} onOpenChange={setAdding}>
            <DialogTrigger
              render={<Button variant="secondary" className="self-start max-sm:w-full" />}
            >
              <IoFingerPrint data-icon="inline-start" />
              {m.passkey_add()}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{m.passkey_add()}</DialogTitle>
                <DialogDescription>{m.passkey_description()}</DialogDescription>
              </DialogHeader>
              <ConfirmReader>
                <AddPasskey besides={passkeys} onAdded={() => setAdding(false)} />
              </ConfirmReader>
            </DialogContent>
          </Dialog>
        )}
      </CardContent>
    </Card>
  );
}

function ListedPasskey({ passkey }: { passkey: Listed[number] }) {
  const { about, id } = passkey;
  const locale = useSelector(localeAtom);
  const remove = useRemovePasskey();
  const [asked, setAsked] = useState(false);
  const name = about?.device || m.passkey_one();
  return (
    <Row>
      <RowContent>
        <RowTitle>{name}</RowTitle>
        {about && (
          <RowDescription>{m.passkey_made({ day: formatDate(about.made, locale) })}</RowDescription>
        )}
      </RowContent>
      <RowTrailing>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={m.passkey_remove({ name })}
          onClick={() => setAsked(true)}
        >
          <IoTrash />
        </Button>
      </RowTrailing>
      <AlertDialog open={asked} onOpenChange={setAsked}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.passkey_remove_title()}</AlertDialogTitle>
            <AlertDialogDescription>{m.passkey_remove_description()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(id, {
                  onError: () => toast.add({ title: m.passkey_remove_failed(), type: "error" }),
                })
              }
            >
              {remove.isPending && <Spinner data-icon="inline-start" />}
              {m.passkey_remove_submit()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Row>
  );
}
