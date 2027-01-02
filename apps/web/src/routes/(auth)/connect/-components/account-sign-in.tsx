import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { IoFingerPrint, IoQrCode } from "react-icons/io5";

import { QrReader } from "#/components/qr-reader.tsx";
import { AccountKeyInput } from "#/components/secret-input.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { InputGroupButton } from "#/components/ui/input-group.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { usePasskeysWork } from "#/features/account-key/index.ts";
import { shownError } from "#/lib/field-error.ts";
import { byPasskey } from "#/lib/passkey.ts";
import { readSignIn } from "@aqmoney/core/connect/account-key.ts";
import { ownServer } from "@aqmoney/core/lib/device-preferences.ts";
import {
  AQMONEY_SERVER,
  parseServerAddress,
  reachServer,
} from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { Step } from "./connect-page.tsx";
import { useEnter } from "./open-link.tsx";
import { SignInFailed } from "./sign-in-failed.tsx";

type Action = "passkey" | "key" | "start" | "move";

// The sign-in to an AqMoney account, on our server or (`own`) on one the reader names: a face or a finger, or the
// account's key where the browser has no passkeys or the reader wants that. Or a new account, or one from before accounts
// had keys.
export function AccountSignIn({ own, onStep }: { own: boolean; onStep: (step: Step) => void }) {
  const saved = useSelector(ownServer.atom);
  const passkeys = usePasskeysWork();
  const [keyWanted, setKeyWanted] = useState(false);
  const enter = useEnter(onStep);
  const go = useMutation({
    mutationFn: async ({
      action,
      key,
      server,
    }: {
      action: Action;
      key: string;
      server: string;
    }) => {
      if (action === "start" || action === "move") {
        await reachServer(server);
        return onStep({ kind: action, server });
      }
      if (action === "key") {
        const signIn = readSignIn(key, server);
        return signIn && enter(signIn);
      }
      const passkey = await byPasskey(server);
      return passkey && enter(passkey.signIn, passkey.lock);
    },
  });
  const form = useForm({
    defaultValues: { server: own ? saved : AQMONEY_SERVER, key: "" },
    onSubmit: ({ value }) => {
      const server = parseServerAddress(value.server) ?? AQMONEY_SERVER;
      // a failure shows below the form
      return go.mutateAsync({ action: "key", key: value.key, server }).catch(() => {});
    },
  });
  /** What needs the server alone, and no key. */
  const start = (action: Exclude<Action, "key">) => {
    const server = parseServerAddress(form.getFieldValue("server"));
    if (server) {
      go.mutate({ action, key: "", server });
      return;
    }
    form.setFieldMeta("server", (meta) => ({ ...meta, isBlurred: true }));
    void form.validateField("server", "change");
  };
  const busy = (action: Action) => go.isPending && go.variables.action === action;
  // known in a moment
  if (passkeys === undefined) {
    return null;
  }
  const byKey = keyWanted || !passkeys;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldGroup>
        <FieldDescription>
          {own ? m.connect_server_lead() : m.connect_aqmoney_lead()}
        </FieldDescription>
        {own && (
          <form.Field
            name="server"
            validators={{
              onChange: ({ value }) =>
                parseServerAddress(value) ? undefined : m.connect_server_invalid(),
            }}
          >
            {(field) => {
              const error = shownError(field.state.meta, form.state.submissionAttempts);
              return (
                <Field data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor={field.name}>{m.connect_server_label()}</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="money.example.com"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                    disabled={go.isPending}
                  />
                  {error && <FieldError>{error}</FieldError>}
                </Field>
              );
            }}
          </form.Field>
        )}
        {byKey && (
          <form.Field
            name="key"
            validators={{
              onChange: ({ value }) => (readSignIn(value) ? undefined : m.account_key_invalid()),
            }}
          >
            {(field) => {
              const error = shownError(field.state.meta, form.state.submissionAttempts);
              return (
                <Field data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor={field.name}>{m.account_key()}</FieldLabel>
                  <AccountKeyInput
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                    disabled={go.isPending}
                  >
                    <ScanKey
                      onKey={(key) => {
                        field.handleChange(key);
                        void form.handleSubmit();
                      }}
                    />
                  </AccountKeyInput>
                  {error ? (
                    <FieldError>{error}</FieldError>
                  ) : (
                    <FieldDescription>{m.account_key_help()}</FieldDescription>
                  )}
                </Field>
              );
            }}
          </form.Field>
        )}
        <SignInFailed error={go.error} />
        <div className="flex flex-col gap-3">
          {byKey ? (
            <Button key="key" type="submit" size="lg" disabled={go.isPending}>
              {busy("key") && <Spinner data-icon="inline-start" />}
              {busy("key") ? m.connect_submitting() : m.connect_submit()}
            </Button>
          ) : (
            <Button
              key="passkey"
              size="lg"
              disabled={go.isPending}
              onClick={() => start("passkey")}
            >
              {busy("passkey") ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <IoFingerPrint data-icon="inline-start" />
              )}
              {m.connect_submit()}
            </Button>
          )}
          <Button
            variant="outline"
            size="lg"
            disabled={go.isPending}
            onClick={() => start("start")}
          >
            {busy("start") && <Spinner data-icon="inline-start" />}
            {m.connect_create_account()}
          </Button>
        </div>
        <div className="flex flex-col items-center gap-1">
          {passkeys && (
            <Button
              variant="quiet"
              disabled={go.isPending}
              onClick={() => {
                go.reset();
                setKeyWanted(!keyWanted);
              }}
            >
              {keyWanted ? m.connect_without_key() : m.connect_with_key()}
            </Button>
          )}
          <Button variant="quiet" disabled={go.isPending} onClick={() => start("move")}>
            {busy("move") && <Spinner data-icon="inline-start" />}
            {m.move_link()}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}

/** The key out of its QR code: on another screen, on paper, or in the picture that was saved. */
function ScanKey({ onKey }: { onKey: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <InputGroupButton size="icon-sm" variant="quiet" aria-label={m.account_key_scan()} />
        }
      >
        <IoQrCode />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.account_key_scan()}</DialogTitle>
          <DialogDescription>{m.account_key_scan_description()}</DialogDescription>
        </DialogHeader>
        {open && (
          <QrReader
            wrong={m.account_key_scan_wrong()}
            onCode={(code) => {
              const right = readSignIn(code) !== undefined;
              if (right) {
                setOpen(false);
                onKey(code);
              }
              return right;
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
