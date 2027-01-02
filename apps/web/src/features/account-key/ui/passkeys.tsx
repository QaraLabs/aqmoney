import { fromBase64, toBase64 } from "@aqmoney/engine/vault/primitives.ts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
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
import { forgetPasskey, makePasskey, passkeysWork } from "#/lib/passkey.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { PASSKEY_SALT } from "@aqmoney/core/connect/passkey.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { isoDate } from "@aqmoney/core/lib/month.ts";
import {
  useAddPasskey,
  usePasskeys,
  useRemovePasskey,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

type Listed = NonNullable<ReturnType<typeof usePasskeys>["data"]>;

/** Whether this browser can sign in with a passkey, and make one; false until that is known. */
export function usePasskeysWork(): boolean {
  const { data = false } = useQuery({
    queryKey: ["passkeys-work"],
    queryFn: passkeysWork,
    networkMode: "always",
    staleTime: Infinity,
  });
  return data;
}

const credentials = (passkeys: Listed) =>
  passkeys.flatMap(({ about }) => (about ? [fromBase64(about.credential)] : []));

/** For when the account key is gone that these open: this browser's password manager need not offer them again. */
export async function forgetPasskeys(passkeys: Listed = []): Promise<void> {
  await Promise.all(credentials(passkeys).map(forgetPasskey));
}

/** What the reader calls this device; empty when the browser does not say. */
function deviceName(): string {
  const { maxTouchPoints, userAgent } = navigator;
  const name = ["iPhone", "iPad", "Android", "Macintosh", "Windows", "Linux"].find((system) =>
    userAgent.includes(system),
  );
  // an iPad says it is a Mac, which has no touch screen
  return name === "Macintosh" ? (maxTouchPoints > 0 ? "iPad" : "Mac") : (name ?? "");
}

/** Makes a passkey that opens the reader's account key, or that of `signIn`. Browsers want a press for it. */
export function AddPasskey({
  besides,
  signIn,
  onAdded,
}: {
  /** The passkeys there are. */
  besides?: Listed;
  signIn?: Required<SignIn>;
  onAdded: () => void;
}) {
  const save = useAddPasskey();
  const add = useMutation({
    mutationFn: async () => {
      const made = await makePasskey({
        name: m.passkey_name_account,
        salt: PASSKEY_SALT,
        besides: credentials(besides ?? []),
      });
      if (!made) {
        return;
      }
      const { here, id, secret } = made;
      const device = here ? deviceName() : "";
      const about = { credential: toBase64(id), device, made: isoDate(new Date()) };
      try {
        await save({ secret, about }, signIn);
      } catch (error) {
        await forgetPasskey(id);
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

/** Says where a passkey is added, once an account opened in a way that has no step for it. */
export function useOfferPasskey(): () => void {
  const work = usePasskeysWork();
  const navigate = useNavigate();
  return () => {
    if (work) {
      const shown = toast.add({
        title: m.passkey_offer_title(),
        timeout: 15_000,
        actionProps: {
          children: m.passkey_add(),
          onClick: () => {
            toast.close(shown);
            void navigate({ to: "/settings", search: { section: "account" } });
          },
        },
      });
    }
  };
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
                  onSuccess: () => void forgetPasskeys([passkey]),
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
