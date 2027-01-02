import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import { IoWarning } from "react-icons/io5";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { KeepKey, useOfferPasskey } from "#/features/account-key/index.ts";
import { shownError } from "#/lib/field-error.ts";
import { makeKey } from "@aqmoney/core/connect/account-key.ts";
import { aqmoneyErrorMessage, isShared } from "@aqmoney/core/connect/error-message.ts";
import { useMoveAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { StepPage } from "./step-page.tsx";

const fields = { email: m.move_email, password: m.move_password };
const required = ({ value }: { value: string }) =>
  value.trim() === "" ? m.members_required() : undefined;

/**
 * An account with an email and a password becomes one that opens with a key: first the two, then the key to keep. One that
 * others share is moved only once the reader has read what that means for them.
 */
export function MoveAccount({ server, onBack }: { server: string; onBack: () => void }) {
  const [made] = useState(() => makeKey(server));
  const [keeping, setKeeping] = useState(false);
  const [withMembers, setWithMembers] = useState(false);
  const move = useMoveAccount();
  const offerPasskey = useOfferPasskey();
  const shared = isShared(move.error);
  const form = useForm({
    defaultValues: { email: "", password: "" },
    onSubmit: () => {
      setWithMembers(shared);
      setKeeping(true);
    },
  });

  if (keeping) {
    return (
      <StepPage
        title={m.key_title()}
        description={m.key_description()}
        onBack={() => setKeeping(false)}
      >
        <KeepKey
          text={made.text}
          submit={m.move_submit()}
          submitting={m.move_submitting()}
          pending={move.isPending}
          onSubmit={() => {
            const { email, password } = form.state.values;
            move
              .mutateAsync({ signIn: made.signIn, email: email.trim(), password, withMembers })
              .then((oldRemains) => {
                if (oldRemains) {
                  toast.add({ title: m.move_old_remains(), type: "error" });
                }
                offerPasskey();
              })
              // said above the email and the password, which are what may be wrong
              .catch(() => setKeeping(false));
          }}
        />
      </StepPage>
    );
  }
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
          <Button type="submit" size="lg">
            {shared ? m.move_shared_confirm() : m.lock_new_submit()}
          </Button>
        </FieldGroup>
      </form>
    </StepPage>
  );
}
