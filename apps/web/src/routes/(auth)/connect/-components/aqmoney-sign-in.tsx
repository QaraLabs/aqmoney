import { GlobeIcon, WarningIcon } from "@phosphor-icons/react";
import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { InputGroup, InputGroupAddon, InputGroupInput } from "#/components/ui/input-group.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { shownError } from "#/lib/field-error.ts";
import { AQMONEY_SERVER, normalizeServer } from "#/shared/api/aqmoney/oauth.ts";
import { m } from "#/shared/i18n/messages.js";

import { aqmoneyErrorMessage } from "../../-lib/error-message.ts";
import { goToServerSignIn } from "../../-lib/go-to-server-sign-in.ts";

// The AqMoney sign-in: which server (ours by default, or one the reader runs), then Sign in, which
// opens the server's own login page, or Create account. Both check the address first.
export function AqMoneySignIn({ initialServer }: { initialServer: string | undefined }) {
  const navigate = useNavigate();
  const signIn = useMutation({
    mutationFn: (server: string) => goToServerSignIn(server, false),
  });

  const form = useForm({
    defaultValues: { server: initialServer ?? AQMONEY_SERVER },
    onSubmitMeta: { action: "sign-in" as "sign-in" | "sign-up" },
    onSubmit: ({ value, meta }) => {
      const server = normalizeServer(value.server);
      if (!server) return;
      if (meta.action === "sign-up") void navigate({ to: "/connect/signup", search: { server } });
      else signIn.mutate(server);
    },
  });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit({ action: "sign-in" });
      }}
    >
      <FieldGroup>
        <FieldDescription>{m.connect_aqmoney_lead()}</FieldDescription>
        <form.Field
          name="server"
          validators={{
            onChange: ({ value }) =>
              normalizeServer(value) ? undefined : m.connect_server_invalid(),
          }}
        >
          {(field) => {
            const error = shownError(field.state.meta, form.state.submissionAttempts);
            return (
              <Field data-invalid={error ? true : undefined}>
                <FieldLabel htmlFor={field.name}>{m.connect_server_label()}</FieldLabel>
                <InputGroup>
                  <InputGroupAddon>
                    <GlobeIcon />
                  </InputGroupAddon>
                  <InputGroupInput
                    id={field.name}
                    name={field.name}
                    type="url"
                    inputMode="url"
                    autoComplete="url"
                    spellCheck={false}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                    disabled={signIn.isPending}
                  />
                </InputGroup>
                {error ? (
                  <FieldError>{error}</FieldError>
                ) : (
                  <FieldDescription>{m.connect_server_help()}</FieldDescription>
                )}
              </Field>
            );
          }}
        </form.Field>
        {signIn.error && (
          <Alert variant="destructive" role="alert">
            <WarningIcon />
            <AlertTitle>{m.connect_failed()}</AlertTitle>
            <AlertDescription>{aqmoneyErrorMessage(signIn.error)}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" size="lg" disabled={signIn.isPending}>
          {signIn.isPending && <Spinner data-icon="inline-start" />}
          {signIn.isPending ? m.connect_redirecting() : m.connect_submit()}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={signIn.isPending}
          onClick={() => void form.handleSubmit({ action: "sign-up" })}
        >
          {m.connect_create_account()}
        </Button>
      </FieldGroup>
    </form>
  );
}
