import { IoOpen } from "react-icons/io5";

import { CopyButton } from "#/components/copy-button.tsx";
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
import { ConfirmReader } from "#/features/lock/index.ts";
import {
  ASSISTANTS_GUIDE,
  assistantCommand,
  assistantsAddress,
} from "@aqmoney/core/connect/assistants.ts";
import { useAccountKey, useSyncServer } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// Settings, Account: what an AI assistant is given to open the account with, which is the server's address for it and
// the account key. Asks who is there first.
export function AssistantsCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.assistants_title()}</CardTitle>
        <CardDescription>{m.assistants_description()}</CardDescription>
      </CardHeader>
      <CardContent>
        <Dialog>
          <DialogTrigger render={<Button variant="secondary" className="max-sm:w-full" />}>
            {m.assistants_connect()}
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{m.assistants_connect()}</DialogTitle>
              <DialogDescription>{m.assistants_steps()}</DialogDescription>
            </DialogHeader>
            <ConfirmReader>
              <Connection />
            </ConfirmReader>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

function Connection() {
  const server = useSyncServer();
  const { data: key, isError } = useAccountKey();
  if (isError || key === null) {
    return <p className="text-destructive">{m.account_key_read_failed()}</p>;
  }
  if (!server || key === undefined) {
    return null;
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Given label={m.assistants_address()} text={assistantsAddress(server)} />
      <Given label={m.account_key()} text={key} />
      <Given label={m.assistants_command()} text={assistantCommand(server, key)} />
      <Button
        variant="quiet"
        className="self-start"
        render={<a href={ASSISTANTS_GUIDE} target="_blank" rel="noreferrer" />}
        nativeButton={false}
      >
        {m.assistants_more()}
        <IoOpen data-icon="inline-end" />
      </Button>
    </div>
  );
}

function Given({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="type-label">{label}</p>
      <div className="flex items-center gap-2">
        <p
          aria-label={label}
          className="min-w-0 flex-1 truncate rounded-xl bg-muted px-3 py-2 font-mono text-sm select-all"
        >
          {text}
        </p>
        <CopyButton variant="secondary" text={text} failed={m.assistants_copy_failed()} />
      </div>
    </div>
  );
}
