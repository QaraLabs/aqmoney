import { useForm } from "@tanstack/react-form";
import { IoWarning } from "react-icons/io5";

import { AuthLayout } from "#/components/auth-layout.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { alsoUnlockLabel } from "#/lib/biometrics.ts";
import { shownError } from "#/lib/field-error.ts";
import { sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { useBiometrics, useProtect } from "@aqmoney/core/shared/lock/use-lock.ts";

import { newPasswordError, NewPasswordField } from "./new-password-field.tsx";

// The password of this device, chosen once: after the first sign-in on it, and by a reader whose data an earlier version
// kept here without one. The app does not open before it is set.
export function ProtectScreen() {
  const protect = useProtect();
  const offered = useBiometrics().data?.available ?? false;
  const form = useForm({
    defaultValues: { password: "", biometrics: true },
    onSubmit: ({ value }) =>
      protect
        .mutateAsync({ password: value.password, biometrics: offered && value.biometrics })
        .then((whole) => {
          if (!whole) {
            toast.add({ title: m.lock_also_failed(), type: "error" });
          }
        })
        .catch(() => {}),
  });

  return (
    <AuthLayout>
      <div className="flex flex-col gap-2">
        <h1 className="type-headline">{m.lock_new_title()}</h1>
        <p className="text-muted-foreground">{m.lock_new_description()}</p>
      </div>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.Field name="password" validators={{ onChange: newPasswordError }}>
            {(field) => (
              <NewPasswordField
                name={field.name}
                autoFocus
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
                error={shownError(field.state.meta, form.state.submissionAttempts)}
                disabled={protect.isPending}
              />
            )}
          </form.Field>
          {offered && (
            <form.Field name="biometrics">
              {(field) => (
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor={field.name}>{alsoUnlockLabel()}</FieldLabel>
                    <FieldDescription id="also-description">
                      {m.lock_also_description()}
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id={field.name}
                    aria-describedby="also-description"
                    checked={field.state.value}
                    onCheckedChange={field.handleChange}
                    disabled={protect.isPending}
                  />
                </Field>
              )}
            </form.Field>
          )}
          {protect.error && (
            <Alert variant="destructive" role="alert">
              <IoWarning />
              <AlertTitle>{m.lock_new_failed()}</AlertTitle>
              <AlertDescription>{sessionErrorMessage(protect.error)}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" size="lg" disabled={protect.isPending}>
            {protect.isPending && <Spinner data-icon="inline-start" />}
            {m.lock_new_submit()}
          </Button>
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}
