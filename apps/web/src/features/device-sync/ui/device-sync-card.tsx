import { IoWarning } from "react-icons/io5";
import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { AccountKeyInput } from "#/components/secret-input.tsx";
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
import { Alert, AlertDescription } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "#/components/ui/field.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { KeepKey, ShowKey, usePasskeysWork } from "#/features/account-key/index.ts";
import { shownError } from "#/lib/field-error.ts";
import { byPasskey } from "#/lib/passkey.ts";
import { readSignIn } from "@aqmoney/core/connect/account-key.ts";
import type { NewKey } from "@aqmoney/core/connect/account-key.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { ownServer, syncGroupsOff } from "@aqmoney/core/lib/device-preferences.ts";
import {
  AQMONEY_SERVER,
  parseServerAddress,
  reachServer,
  UnreachableServerError,
} from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import {
  useBackend,
  useConnectServer,
  useKeepToken,
  useMakeAccount,
  useMirror,
  useSavedSetup,
  useStopSync,
  useSyncServer,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { SETTING_GROUPS } from "@aqmoney/core/shared/settings-sync/settings.ts";
import type { SettingGroup } from "@aqmoney/core/shared/settings-sync/settings.ts";

// Settings: what follows the reader to their other devices, and what of it. An AqMoney account keeps it itself; a ZenMoney
// session needs an account for it, with a key of its own.
export function DeviceSyncCard() {
  const server = useSyncServer();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.setup_title()}</CardTitle>
        <CardDescription>{m.setup_description()}</CardDescription>
      </CardHeader>
      <CardContent>{server ? <Choices server={server} /> : <Connect />}</CardContent>
    </Card>
  );
}

const groupText: Record<SettingGroup, { title: () => string; description: () => string }> = {
  appearance: {
    title: m.setup_group_appearance,
    description: m.setup_group_appearance_description,
  },
  entry: { title: m.setup_group_entry, description: m.setup_group_entry_description },
  accounts: { title: m.setup_group_accounts, description: m.setup_group_accounts_description },
  layout: { title: m.setup_group_layout, description: m.setup_group_layout_description },
  labs: { title: m.settings_labs, description: m.setup_group_labs_description },
};

function Choices({ server }: { server: string }) {
  const off = useSelector(syncGroupsOff.atom);
  const zenmoney = useBackend() === "zenmoney";
  const mirror = useMirror();
  const saved = useSavedSetup();
  const keep = useKeepToken();
  const stop = useStopSync();
  // an AqMoney account has a ZenMoney token only while it also writes there; a saved one can always be deleted
  const noToken = !zenmoney && !mirror.enabled && !saved.data;
  return (
    <FieldGroup className="gap-5">
      <p className="text-muted-foreground">{m.setup_connected({ server: new URL(server).host })}</p>
      {saved.isError && (
        <Alert variant="destructive" role="alert">
          <IoWarning />
          <AlertDescription>{m.setup_failed()}</AlertDescription>
        </Alert>
      )}
      <FieldTitle>{m.setup_what()}</FieldTitle>
      {SETTING_GROUPS.map((group) => (
        <Choice
          key={group}
          id={`sync-${group}`}
          title={groupText[group].title()}
          description={groupText[group].description()}
          checked={!off.includes(group)}
          onCheckedChange={(on) =>
            syncGroupsOff.set(on ? off.filter((g) => g !== group) : [...off, group])
          }
        />
      ))}
      <Choice
        id="sync-token"
        title={m.setup_token()}
        description={noToken ? m.setup_token_needs_mirror() : m.setup_token_description()}
        checked={!!saved.data}
        disabled={noToken || !saved.isSuccess || keep.isPending}
        onCheckedChange={(on) =>
          keep.mutate(on, {
            onError: () => toast.add({ title: m.setup_failed(), type: "error" }),
          })
        }
      />
      {zenmoney && (
        <div className="flex flex-wrap gap-3">
          <ShowKey />
          <Button
            variant="secondary"
            className="max-sm:w-full"
            disabled={stop.isPending}
            onClick={() => stop.mutate(false)}
          >
            {m.setup_disconnect()}
          </Button>
          <Erase />
        </div>
      )}
    </FieldGroup>
  );
}

function Choice({
  id,
  title,
  description,
  ...checkbox
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal">
      <Checkbox id={id} {...checkbox} />
      <FieldContent>
        <FieldLabel htmlFor={id}>{title}</FieldLabel>
        <FieldDescription>{description}</FieldDescription>
      </FieldContent>
    </Field>
  );
}

/** Deletes what the server keeps for syncing, and with it the account that was made for that. */
function Erase() {
  const stop = useStopSync();
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="destructive" className="max-sm:w-full" />}>
        {m.setup_erase()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.setup_erase_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.setup_erase_description()}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={stop.isPending}
            onClick={() =>
              stop.mutate(true, {
                onError: () => toast.add({ title: m.setup_failed(), type: "error" }),
              })
            }
          >
            {stop.isPending && <Spinner data-icon="inline-start" />}
            {m.setup_erase()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Connect() {
  const saved = useSelector(ownServer.atom);
  const connect = useConnectServer();
  const make = useMakeAccount();
  const passkeys = usePasskeysWork();
  const [made, setMade] = useState<NewKey>();
  const form = useForm({
    defaultValues: { server: saved, key: "" },
    // a failure shows below the form
    onSubmit: ({ value }) => use.mutateAsync(value).catch(() => {}),
  });
  const use = useMutation({
    /** Without a key a passkey opens it. */
    mutationFn: async ({ key, server }: { key?: string; server: string }) => {
      const address = parseServerAddress(server) ?? AQMONEY_SERVER;
      const signIn = key === undefined ? await byPasskey(address) : readSignIn(key, address);
      if (signIn) {
        await reachServer(signIn.server);
        await connect.mutateAsync({ server: signIn.server, key: signIn.token });
      }
    },
  });
  const create = useMutation({
    mutationFn: async (server: string) => {
      const address = parseServerAddress(server) ?? AQMONEY_SERVER;
      await reachServer(address);
      setMade(await make.mutateAsync(address));
    },
  });
  const busy = use.isPending || create.isPending;
  const byKey = use.isPending && use.variables.key !== undefined;
  /** What needs the server alone, and no key. */
  const withServer = (go: (server: string) => void) => {
    use.reset();
    create.reset();
    const server = form.getFieldValue("server");
    if (serverError({ value: server }) === undefined) {
      go(server);
    }
  };
  const error = use.error ?? create.error;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        create.reset();
        void form.handleSubmit();
      }}
    >
      <FieldGroup className="gap-5">
        <form.Field name="server" validators={{ onChange: serverError }}>
          {(field) => {
            const wrong = shownError(field.state.meta, form.state.submissionAttempts);
            return (
              <Field data-invalid={wrong ? true : undefined}>
                <FieldLabel htmlFor="sync-server">{m.setup_server_label()}</FieldLabel>
                <Input
                  id="sync-server"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="api.aqmoney.app"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  aria-invalid={wrong ? true : undefined}
                  disabled={busy}
                />
                {wrong ? (
                  <FieldError>{wrong}</FieldError>
                ) : (
                  <FieldDescription>{m.setup_server_help()}</FieldDescription>
                )}
              </Field>
            );
          }}
        </form.Field>
        <form.Field
          name="key"
          validators={{
            onSubmit: ({ value }) => (readSignIn(value) ? undefined : m.account_key_invalid()),
          }}
        >
          {(field) => {
            const [wrong] = field.state.meta.errors;
            return (
              <Field data-invalid={wrong ? true : undefined}>
                <FieldLabel htmlFor="sync-key">{m.account_key()}</FieldLabel>
                <AccountKeyInput
                  id="sync-key"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  aria-invalid={wrong ? true : undefined}
                  disabled={busy}
                />
                {wrong ? (
                  <FieldError>{wrong}</FieldError>
                ) : (
                  <FieldDescription>{m.setup_key_help()}</FieldDescription>
                )}
              </Field>
            );
          }}
        </form.Field>
        {error && (
          <Alert variant="destructive" role="alert">
            <IoWarning />
            <AlertDescription>
              {error instanceof UnreachableServerError
                ? m.connect_server_unreachable({ origin: location.origin })
                : aqmoneyErrorMessage(error)}
            </AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>
            {byKey && <Spinner data-icon="inline-start" />}
            {m.setup_connect()}
          </Button>
          {passkeys && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => withServer((server) => use.mutate({ server }))}
            >
              {use.isPending && !byKey && <Spinner data-icon="inline-start" />}
              {m.setup_connect_passkey()}
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => withServer((server) => create.mutate(server))}
          >
            {create.isPending && <Spinner data-icon="inline-start" />}
            {m.setup_connect_new()}
          </Button>
        </div>
      </FieldGroup>
      <Dialog open={made !== undefined} onOpenChange={(open) => !open && setMade(undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{m.key_title()}</DialogTitle>
            <DialogDescription>{m.key_description()}</DialogDescription>
          </DialogHeader>
          {made && (
            <KeepKey
              text={made.text}
              submit={m.lock_new_submit()}
              pending={connect.isPending}
              failure={
                connect.error ? { title: m.connect_failed(), error: connect.error } : undefined
              }
              onSubmit={() =>
                connect.mutate({ server: made.signIn.server, key: made.signIn.token })
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </form>
  );
}

/** Empty is ours. */
const serverError = ({ value }: { value: string }) =>
  value.trim() === "" || parseServerAddress(value) ? undefined : m.connect_server_invalid();
