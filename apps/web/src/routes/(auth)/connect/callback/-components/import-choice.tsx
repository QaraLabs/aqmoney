import { IoWarning } from "react-icons/io5";
import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";

import { ZenMoneyTokenInput } from "#/components/zenmoney-token-input.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { MirrorCheckbox } from "#/features/zenmoney-link/index.ts";
import type { AqMoneySignIn } from "@aqmoney/core/connect/server-link.ts";
import { mirrorErrorMessage } from "@aqmoney/core/zenmoney-link/error-message.ts";
import { shownError } from "#/lib/field-error.ts";
import { RestoreBackup } from "#/features/restore-backup/index.ts";
import { importBackup, importZenMoney } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { useConnect, useEnableMirror } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";

// A new AqMoney account, signed in: copy a ZenMoney account into it, or start with it empty. The
// ZenMoney token goes to the AqMoney server for the import alone, and is kept here only when the reader
// ticks Also write to ZenMoney, which is offered here because this is where the token is at hand.
// Either way the account then opens with a full sync, so the app shows what was imported.
export function ImportChoice({ signIn }: { signIn: AqMoneySignIn }) {
  const { server } = signIn.aqmoney;
  const connect = useConnect();
  const enableMirror = useEnableMirror();
  const importing = useMutation({
    mutationFn: (zenmoneyToken: string) => importZenMoney(server, signIn.token, zenmoneyToken),
  });
  const busy = importing.isPending || connect.isPending;

  const form = useForm({
    defaultValues: { token: "", mirror: false },
    onSubmit: async ({ value }) => {
      // a failure shows below the form; the session opening moves on
      // after an import that went through, only opening the account is left to retry
      const imported = importing.isSuccess
        ? Promise.resolve()
        : importing.mutateAsync(value.token.trim());
      const opened = await imported
        .then(() => connect.mutateAsync(signIn))
        .then(
          () => true,
          () => false,
        );
      // the session is open now and the screen is leaving: a refusal can only be a toast, and Settings still offers it
      if (opened && value.mirror) {
        await enableMirror.mutateAsync(value.token.trim()).catch((error: unknown) =>
          toast.add({
            title: m.mirror_enable_failed(),
            description: mirrorErrorMessage(error),
            type: "error",
          }),
        );
      }
    },
  });

  const error = importing.error ?? connect.error;

  return (
    <>
      <h1 className="type-headline">{m.import_title()}</h1>
      <FieldGroup>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <FieldGroup>
            <div className="flex flex-col gap-2">
              <h2 className="type-title">{m.import_heading()}</h2>
              <FieldDescription>
                {m.import_description({ server: new URL(server).host })}
              </FieldDescription>
            </div>
            <form.Field
              name="token"
              validators={{
                onChange: ({ value }) =>
                  value.trim() === "" ? m.connect_token_required() : undefined,
              }}
            >
              {(field) => {
                const fieldError = shownError(field.state.meta, form.state.submissionAttempts);
                return (
                  <Field data-invalid={fieldError ? true : undefined}>
                    <FieldLabel htmlFor={field.name}>{m.connect_token_label()}</FieldLabel>
                    <ZenMoneyTokenInput
                      id={field.name}
                      name={field.name}
                      value={field.state.value}
                      onChange={(event) => field.handleChange(event.target.value)}
                      onBlur={field.handleBlur}
                      aria-invalid={fieldError ? true : undefined}
                      disabled={busy}
                    />
                    {fieldError && <FieldError>{fieldError}</FieldError>}
                  </Field>
                );
              }}
            </form.Field>
            <form.Field name="mirror">
              {(field) => (
                <MirrorCheckbox
                  id="import-mirror"
                  checked={field.state.value}
                  disabled={busy}
                  onCheckedChange={field.handleChange}
                />
              )}
            </form.Field>
            {error && (
              <Alert variant="destructive" role="alert">
                <IoWarning />
                <AlertTitle>{importing.error ? m.import_failed() : m.connect_failed()}</AlertTitle>
                <AlertDescription>{aqmoneyErrorMessage(error)}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" size="lg" disabled={busy}>
              {importing.isPending && <Spinner data-icon="inline-start" />}
              {importing.isPending ? m.import_submitting() : m.import_submit()}
            </Button>
          </FieldGroup>
        </form>
        <FieldSeparator>{m.connect_or()}</FieldSeparator>
        <div className="flex flex-col gap-4">
          <h2 className="type-title">{m.restore_heading()}</h2>
          <RestoreBackup
            restore={async (file) => {
              await importBackup(server, file, { accessToken: signIn.token });
            }}
            disabled={busy}
            onRestored={() => connect.mutate(signIn)}
          />
        </div>
        <FieldSeparator>{m.connect_or()}</FieldSeparator>
        <Button variant="outline" size="lg" disabled={busy} onClick={() => connect.mutate(signIn)}>
          {connect.isPending && <Spinner data-icon="inline-start" />}
          {connect.isPending ? m.connect_submitting() : m.import_scratch()}
        </Button>
      </FieldGroup>
    </>
  );
}
