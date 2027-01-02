import { useForm } from "@tanstack/react-form";
import { IoWarning } from "react-icons/io5";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { offerSpareKey } from "#/features/account-key/index.ts";
import { shownError } from "#/lib/field-error.ts";
import { aqmoneyErrorMessage, isShared } from "@aqmoney/core/connect/error-message.ts";
import { useMoveAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { StepPage } from "./step-page.tsx";

const fields = { email: m.move_email, password: m.move_password };
const required = ({ value }: { value: string }) =>
  value.trim() === "" ? m.members_required() : undefined;

/**
 * An account with an email and a password becomes an encrypted one. One that others share is moved only once the reader
 * has read what that means for them.
 */
export function MoveAccount({ server, onBack }: { server: string; onBack: () => void }) {
  const move = useMoveAccount();
  const shared = isShared(move.error);
  const form = useForm({
    defaultValues: { email: "", password: "" },
    onSubmit: ({ value: { email, password } }) =>
      move.mutateAsync({ server, email: email.trim(), password, withMembers: shared }).then(
        (oldRemains) => {
          if (oldRemains) {
            toast.add({ title: m.move_old_remains(), type: "error" });
          }
          offerSpareKey();
        },
        () => {}, // said above the button
      ),
  });

  return (
    <StepPage title={m.move_title()} description={m.move_description()} onBack={onBack}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <FieldGroup>
          {(["email", "password"] as const).map((name) => (
            <form.Field key={name} name={name} validators={{ onChange: required }}>
              {(field) => {
                const error = shownError(field.state.meta, form.state.submissionAttempts);
                return (
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor={`move-${name}`}>{fields[name]()}</FieldLabel>
                    <Input
                      id={`move-${name}`}
                      name={name}
                      type={name}
                      autoComplete={name === "email" ? "username" : "current-password"}
                      value={field.state.value}
                      onChange={(event) => {
                        move.reset();
                        field.handleChange(event.target.value);
                      }}
                      onBlur={field.handleBlur}
                      aria-invalid={error ? true : undefined}
                      disabled={move.isPending}
                    />
                    {error && <FieldError>{error}</FieldError>}
                  </Field>
                );
              }}
            </form.Field>
          ))}
          {move.error && (
            <Alert variant={shared ? "default" : "destructive"} role="alert">
              <IoWarning />
              {!shared && <AlertTitle>{m.move_failed()}</AlertTitle>}
              <AlertDescription>{aqmoneyErrorMessage(move.error)}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" size="lg" disabled={move.isPending}>
            {move.isPending && <Spinner data-icon="inline-start" />}
            {move.isPending
              ? m.move_submitting()
              : shared
                ? m.move_shared_confirm()
                : m.move_submit()}
          </Button>
        </FieldGroup>
      </form>
    </StepPage>
  );
}
