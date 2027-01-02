import { useForm } from "@tanstack/react-form";
import { IoFingerPrint, IoWarning } from "react-icons/io5";

import { AuthLayout } from "#/components/auth-layout.tsx";
import { PasswordInput } from "#/components/secret-input.tsx";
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
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { unlockLabel } from "#/lib/biometrics.ts";
import { sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { useSignOut } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { useBiometrics, useUnlock, useUnsent } from "@aqmoney/core/shared/lock/use-lock.ts";

// What the app opens on for a reader with data here (DESIGN.md, Lock): this device's face or finger where it was turned
// on, its password, and a way out for whoever forgot that.
export function LockScreen() {
  const unlock = useUnlock();
  const biometrics = useBiometrics();
  const form = useForm({
    defaultValues: { password: "" },
    onSubmit: ({ value }) => unlock.mutateAsync(value.password).catch(() => {}),
  });
  // known in a moment; until then the screen must not choose what has the focus
  if (biometrics.isPending) {
    return <AuthLayout>{null}</AuthLayout>;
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
    <AuthLayout>
      <h1 className="type-headline">{m.lock_title()}</h1>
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
                  {typed ? m.lock_unlocking() : m.lock_unlock()}
                </Button>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
        <Forgotten />
      </FieldGroup>
    </AuthLayout>
  );
}

/** The password cannot be reset, so the way out is to erase what it opens and sign in again. */
function Forgotten() {
  const erase = useSignOut();
  const unsent = useUnsent().data ?? 0;
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="quiet" className="self-center" />}>
        {m.lock_forgot()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.lock_forgot_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.lock_forgot_description()}</AlertDialogDescription>
          {unsent > 0 && (
            <AlertDialogDescription className="text-negative">
              {m.sign_out_unsent({ count: unsent })}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={erase.isPending}
            onClick={() =>
              erase.mutate(undefined, {
                onError: () => toast.add({ title: m.auth_error_storage(), type: "error" }),
              })
            }
          >
            {erase.isPending && <Spinner data-icon="inline-start" />}
            {m.lock_erase()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
