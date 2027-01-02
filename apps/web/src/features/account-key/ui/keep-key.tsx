import { useForm } from "@tanstack/react-form";
import { IoWarning } from "react-icons/io5";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Field, FieldContent, FieldError, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { shownError } from "#/lib/field-error.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { KeyView } from "./key-view.tsx";

/** A new key, to be kept before it is used: whoever goes on without it loses the account with this device. */
export function KeepKey({
  text,
  submit,
  submitting = submit,
  pending = false,
  failure,
  onSubmit,
}: {
  text: string;
  submit: string;
  submitting?: string;
  pending?: boolean;
  failure?: { title: string; error: unknown } | undefined;
  onSubmit: () => void;
}) {
  const form = useForm({ defaultValues: { saved: false }, onSubmit });
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldGroup>
        <KeyView text={text} />
        <form.Field
          name="saved"
          validators={{ onChange: ({ value }) => (value ? undefined : m.key_saved_required()) }}
        >
          {(field) => {
            const error = shownError(field.state.meta, form.state.submissionAttempts);
            return (
              <Field orientation="horizontal" data-invalid={error ? true : undefined}>
                <Checkbox
                  id="key-saved"
                  checked={field.state.value}
                  onCheckedChange={field.handleChange}
                  disabled={pending}
                  aria-invalid={error ? true : undefined}
                />
                <FieldContent>
                  <FieldLabel htmlFor="key-saved">{m.key_saved()}</FieldLabel>
                  {error && <FieldError>{error}</FieldError>}
                </FieldContent>
              </Field>
            );
          }}
        </form.Field>
        {failure && (
          <Alert variant="destructive" role="alert">
            <IoWarning />
            <AlertTitle>{failure.title}</AlertTitle>
            <AlertDescription>{aqmoneyErrorMessage(failure.error)}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" size="lg" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {pending ? submitting : submit}
        </Button>
      </FieldGroup>
    </form>
  );
}
