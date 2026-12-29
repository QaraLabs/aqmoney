import { IoWarning } from "react-icons/io5";
import { useForm } from "@tanstack/react-form";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { DialogFooter } from "#/components/ui/dialog.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { ZenMoneyTokenInput } from "#/components/zenmoney-token-input.tsx";
import { shownError } from "#/lib/field-error.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** A dialog's ZenMoney token field, with what went wrong above its Cancel and submit buttons. */
export function TokenForm({
  submit,
  submitting,
  pending,
  failure,
  onSubmit,
  onCancel,
}: {
  submit: string;
  /** The submit label while the request runs. */
  submitting: string;
  pending: boolean;
  failure?: { title: string; message: string };
  onSubmit: (token: string) => void;
  onCancel: () => void;
}) {
  const form = useForm({
    defaultValues: { token: "" },
    onSubmit: ({ value }) => onSubmit(value.token.trim()),
  });
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldGroup>
        <form.Field
          name="token"
          validators={{
            onChange: ({ value }) => (value.trim() === "" ? m.connect_token_required() : undefined),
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
                  disabled={pending}
                />
                {fieldError && <FieldError>{fieldError}</FieldError>}
              </Field>
            );
          }}
        </form.Field>
        {failure && (
          <Alert variant="destructive" role="alert">
            <IoWarning />
            <AlertTitle>{failure.title}</AlertTitle>
            <AlertDescription>{failure.message}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCancel}>
            {m.cancel()}
          </Button>
          <Button type="submit" disabled={pending}>
            {pending && <Spinner data-icon="inline-start" />}
            {pending ? submitting : submit}
          </Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  );
}
