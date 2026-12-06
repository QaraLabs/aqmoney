import { WarningIcon } from "@phosphor-icons/react";
import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";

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
import { shownError } from "#/lib/field-error.ts";
import { importZenMoney } from "#/shared/api/aqmoney/account.ts";
import { useConnect, type SignIn } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { ZenMoneyTokenInput } from "../../../-components/zenmoney-token-input.tsx";
import { aqmoneyErrorMessage } from "../../../-lib/error-message.ts";

// A new AqMoney account, signed in: copy a ZenMoney account into it, or start with it empty. The
// ZenMoney token goes to the AqMoney server for the import alone and is not kept here either.
// Either way the account then opens with a full sync, so the app shows what was imported.
export function ImportChoice({
  signIn,
}: {
  signIn: SignIn & { aqmoney: NonNullable<SignIn["aqmoney"]> };
}) {
  const { server } = signIn.aqmoney;
  const connect = useConnect();
  const importing = useMutation({
    mutationFn: (zenmoneyToken: string) => importZenMoney(server, signIn.token, zenmoneyToken),
  });
  const busy = importing.isPending || connect.isPending;

  const form = useForm({
    defaultValues: { token: "" },
    onSubmit: async ({ value }) => {
      // a failure shows below the form; the session opening moves on
      // after an import that went through, only opening the account is left to retry
      const imported = importing.isSuccess
        ? Promise.resolve()
        : importing.mutateAsync(value.token.trim());
      await imported.then(() => connect.mutateAsync(signIn)).catch(() => {});
    },
  });

  const error = importing.error ?? connect.error;

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="type-headline">{m.import_title()}</h1>
        <p className="text-muted-foreground">{m.import_lead()}</p>
      </div>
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
            {error && (
              <Alert variant="destructive" role="alert">
                <WarningIcon />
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
        <Button variant="outline" size="lg" disabled={busy} onClick={() => connect.mutate(signIn)}>
          {connect.isPending && <Spinner data-icon="inline-start" />}
          {connect.isPending ? m.connect_submitting() : m.import_scratch()}
        </Button>
      </FieldGroup>
    </>
  );
}
