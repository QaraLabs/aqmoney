import { PasswordInput } from "#/components/secret-input.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { passwordProblem } from "@aqmoney/core/shared/lock/device-lock.ts";

const problems = { short: m.lock_new_short, digits: m.lock_new_digits };

/** What is wrong with a new password, for a form's validator. */
export function newPasswordError({ value }: { value: string }): string | undefined {
  const problem = passwordProblem(value);
  return problem && problems[problem]();
}

/** A new password for this device, with what it must be under it. One field: what is typed can be shown. */
export function NewPasswordField({
  name,
  error,
  ...props
}: Omit<React.ComponentProps<typeof PasswordInput>, "autoComplete" | "id"> & {
  name: string;
  error: string | undefined;
}) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={name}>{m.lock_new_password()}</FieldLabel>
      <PasswordInput
        id={name}
        name={name}
        autoComplete="new-password"
        aria-invalid={error ? true : undefined}
        aria-describedby={`${name}-help`}
        {...props}
      />
      {error ? (
        <FieldError id={`${name}-help`}>{error}</FieldError>
      ) : (
        <FieldDescription id={`${name}-help`}>{m.lock_new_help()}</FieldDescription>
      )}
    </Field>
  );
}
