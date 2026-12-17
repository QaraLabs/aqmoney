import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { Page, PageHeader } from "#/components/page.tsx";
import { Alert, AlertDescription } from "#/components/ui/alert.tsx";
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
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Field, FieldContent, FieldDescription, FieldLabel } from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import type { BankConnection, BankPlugin } from "#/shared/api/aqmoney/banks.ts";
import {
  useBackend,
  useBanks,
  useIsMainUser,
  useSyncServer,
} from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { SubpageTitle } from "../../-components/subpage-title.tsx";
import { bankErrorMessage } from "./bank-error-message.ts";
import { bankName } from "./bank-name.ts";
import { BankSync } from "./bank-sync.tsx";
import { ConnectDialog } from "./connect-dialog.tsx";

export function BanksPage() {
  const aqmoney = useBackend() === "aqmoney";
  const main = useIsMainUser();
  return (
    <Page>
      <PageHeader>
        <SubpageTitle>{m.banks_title()}</SubpageTitle>
      </PageHeader>
      <div className="flex w-full max-w-2xl flex-col gap-3 max-sm:gap-2">
        {aqmoney && main ? (
          <Banks />
        ) : (
          <Card>
            <CardContent>
              <p>{aqmoney ? m.banks_main_only() : m.banks_needs_aqmoney()}</p>
            </CardContent>
          </Card>
        )}
      </div>
    </Page>
  );
}

// On means there is a connection, or one is about to be made: turning it off deletes them all, so
// the server has nothing left to reach a bank with.
function Banks() {
  const server = useSyncServer();
  const { connections, plugins, disconnect } = useBanks();
  const [wanted, setWanted] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const list = connections.data;
  if (connections.error) {
    return (
      <Alert variant="destructive" role="alert">
        <AlertDescription>{bankErrorMessage(connections.error)}</AlertDescription>
      </Alert>
    );
  }
  if (!list) return <Spinner className="self-center" />;
  const on = wanted || list.length > 0;
  const turn = (next: boolean) => {
    if (next) setWanted(true);
    else if (list.length > 0) setConfirming(true);
    else setWanted(false);
  };

  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-4">
          <Field orientation="horizontal" className="justify-between">
            <FieldContent>
              <FieldLabel htmlFor="bank-sync">{m.banks_switch()}</FieldLabel>
              <FieldDescription>
                {m.banks_notice({ server: server ? new URL(server).host : "AqMoney" })}
              </FieldDescription>
            </FieldContent>
            <Switch id="bank-sync" checked={on} onCheckedChange={turn} />
          </Field>
          {disconnect.error && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{bankErrorMessage(disconnect.error)}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {on && (
        <>
          {list.map((connection) => (
            <Connection
              key={connection.id}
              connection={connection}
              plugin={plugins.data?.find((plugin) => plugin.id === connection.plugin)}
            />
          ))}
          <Button variant="secondary" className="self-start" onClick={() => setConnecting(true)}>
            <PlusIcon data-icon="inline-start" />
            {m.banks_add()}
          </Button>
        </>
      )}

      {connecting && <ConnectDialog onClose={() => setConnecting(false)} />}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.banks_off_title()}</AlertDialogTitle>
            <AlertDialogDescription>{m.banks_off_description()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirming(false);
                setWanted(false);
                disconnect.mutate(list.map(({ id }) => id));
              }}
            >
              {m.banks_off_confirm()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Connection({
  connection,
  plugin,
}: {
  connection: BankConnection;
  plugin: BankPlugin | undefined;
}) {
  const { disconnect, setAuto } = useBanks();
  // a plugin the server no longer has is named by its id
  const name = plugin ? bankName(plugin).name : connection.plugin;
  const synced =
    connection.lastSync === null
      ? m.banks_never_synced()
      : m.banks_last_sync({
          time: new Date(connection.lastSync * 1000).toLocaleString(getLocale()),
        });
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <AccountGlyph type="checking" company={plugin?.company ?? null} />
          {name}
        </CardTitle>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={m.banks_remove({ name })}
          disabled={disconnect.isPending}
          onClick={() => disconnect.mutate([connection.id])}
        >
          <TrashIcon />
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-muted-foreground">{synced}</p>
        <Field orientation="horizontal" className="justify-between">
          <FieldContent>
            <FieldLabel htmlFor={`auto-${connection.id}`}>{m.banks_auto()}</FieldLabel>
            <FieldDescription>{m.banks_auto_description()}</FieldDescription>
          </FieldContent>
          <Switch
            id={`auto-${connection.id}`}
            checked={connection.auto}
            // a bank that was never signed in to would only ask for its code with nobody there
            disabled={setAuto.isPending || connection.lastSync === null}
            onCheckedChange={(auto) => setAuto.mutate({ id: connection.id, auto })}
          />
        </Field>
        <BankSync connection={connection.id} />
      </CardContent>
    </Card>
  );
}
