import { useForm } from "@tanstack/react-form";
import { IoFingerPrint, IoWarning } from "react-icons/io5";

import { PasswordInput } from "#/components/secret-input.tsx";
import { Alert, AlertDescription } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { unlockLabel } from "#/lib/biometrics.ts";
import { sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { useBiometrics, useConfirmReader } from "@aqmoney/core/shared/lock/use-lock.ts";
import type { useUnlock } from "@aqmoney/core/shared/lock/use-lock.ts";

/** What opens the app on this device: a face or a finger where it was turned on, and the password. */
export function UnlockForm({
  unlock,
  submit,
}: {
  unlock: ReturnType<typeof useUnlock>;
  submit: string;
}) {
  const biometrics = useBiometrics();
  const form = useForm({
    defaultValues: { password: "" },
    onSubmit: ({ value }) => unlock.mutateAsync(value.password).catch(() => {}),
  });
  // known in a moment; until then the form must not choose what has the focus
  if (biometrics.isPending) {
    return null;
  }
  const byFace = biometrics.data?.on ?? false;
  const refused = unlock.data === false && !unlock.isPending;
  const error = !refused
    ? undefined
    : unlock.variables === undefined
      ? m.lock_with_failed()
      : m.lock_wrong();
  const typed = unlock.isPending && unlock.variables !== undefined;

  return (
    <FieldGroup>
      {byFace && (
        <>
          <Button
            size="lg"
            autoFocus
            disabled={unlock.isPending}
            onClick={() => unlock.mutate(undefined)}
          >
            <IoFingerPrint data-icon="inline-start" />
            {unlockLabel()}
          </Button>
          <FieldSeparator>{m.connect_or()}</FieldSeparator>
        </>
      )}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.Field name="password">
            {(field) => (
              <Field data-invalid={error ? true : undefined}>
                <FieldLabel htmlFor={field.name}>{m.lock_password()}</FieldLabel>
                <PasswordInput
                  id={field.name}
                  name={field.name}
                  autoComplete="current-password"
                  autoFocus={!byFace}
                  value={field.state.value}
                  onChange={(event) => {
                    unlock.reset();
                    field.handleChange(event.target.value);
                  }}
                  onBlur={field.handleBlur}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "lock-error" : undefined}
                />
                {error && <FieldError id="lock-error">{error}</FieldError>}
              </Field>
            )}
          </form.Field>
          {unlock.error && (
            <Alert variant="destructive" role="alert">
              <IoWarning />
              <AlertDescription>{sessionErrorMessage(unlock.error)}</AlertDescription>
            </Alert>
          )}
          <form.Subscribe selector={(state) => state.values.password === ""}>
            {(empty) => (
              <Button
                type="submit"
                size="lg"
                variant={byFace ? "outline" : "default"}
                disabled={empty || unlock.isPending}
              >
                {typed && <Spinner data-icon="inline-start" />}
                {typed ? m.lock_unlocking() : submit}
              </Button>
            )}
          </form.Subscribe>
        </FieldGroup>
      </form>
    </FieldGroup>
  );
}

/** Asks who is there before it shows `children`: for what someone who found the app open must not see or do. */
export function ConfirmReader({ children }: { children: React.ReactNode }) {
  const confirm = useConfirmReader();
  return confirm.data ? children : <UnlockForm unlock={confirm} submit={m.lock_new_submit()} />;
}
