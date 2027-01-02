import { useForm } from "@tanstack/react-form";
import { useEffect, useEffectEvent, useState } from "react";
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

type Unlock = ReturnType<typeof useUnlock>;

/** What opens the app on this device: a face or a finger, its password, or either of them. */
export function UnlockForm({
  unlock,
  submit,
  auto = false,
}: {
  unlock: Unlock;
  submit: string;
  /** Asks for the face or the finger at once. */
  auto?: boolean;
}) {
  const biometrics = useBiometrics();
  // known in a moment; until then the form must not choose what has the focus
  if (biometrics.isPending) {
    return null;
  }
  const { alone = false, on = false } = biometrics.data ?? {};
  return (
    <FieldGroup>
      {on && <ByFace unlock={unlock} auto={auto} />}
      {on && !alone && <FieldSeparator>{m.connect_or()}</FieldSeparator>}
      {!alone && <ByPassword unlock={unlock} submit={submit} second={on} />}
      {unlock.error && (
        <Alert variant="destructive" role="alert">
          <IoWarning />
          <AlertDescription>{sessionErrorMessage(unlock.error)}</AlertDescription>
        </Alert>
      )}
    </FieldGroup>
  );
}

function ByFace({ unlock, auto }: { unlock: Unlock; auto: boolean }) {
  const [pressed, setPressed] = useState(false);
  // a browser that wants a press first refuses this one, which is no failure to tell of
  const ask = useEffectEvent(() => unlock.mutate(undefined));
  useEffect(() => {
    if (auto && document.hasFocus()) {
      ask();
    }
  }, [auto]);
  const refused =
    pressed && !unlock.isPending && unlock.data === false && unlock.variables === undefined;
  return (
    <div className="flex flex-col gap-3">
      <Button
        size="lg"
        autoFocus
        disabled={unlock.isPending}
        onClick={() => {
          setPressed(true);
          unlock.mutate(undefined);
        }}
      >
        <IoFingerPrint data-icon="inline-start" />
        {unlockLabel()}
      </Button>
      {refused && <FieldError className="text-center">{m.lock_with_failed()}</FieldError>}
    </div>
  );
}

function ByPassword({
  unlock,
  submit,
  second,
}: {
  unlock: Unlock;
  submit: string;
  /** Under a face or a finger, which comes first. */
  second: boolean;
}) {
  const form = useForm({
    defaultValues: { password: "" },
    onSubmit: ({ value }) => unlock.mutateAsync(value.password).catch(() => {}),
  });
  const typed = unlock.variables !== undefined;
  const wrong = typed && unlock.data === false && !unlock.isPending;
  const trying = typed && unlock.isPending;
  return (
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
            <Field data-invalid={wrong ? true : undefined}>
              <FieldLabel htmlFor={field.name}>{m.lock_password()}</FieldLabel>
              <PasswordInput
                id={field.name}
                name={field.name}
                autoComplete="current-password"
                autoFocus={!second}
                value={field.state.value}
                onChange={(event) => {
                  unlock.reset();
                  field.handleChange(event.target.value);
                }}
                onBlur={field.handleBlur}
                aria-invalid={wrong ? true : undefined}
                aria-describedby={wrong ? "lock-error" : undefined}
              />
              {wrong && <FieldError id="lock-error">{m.lock_wrong()}</FieldError>}
            </Field>
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.password === ""}>
          {(empty) => (
            <Button
              type="submit"
              size="lg"
              variant={second ? "outline" : "default"}
              disabled={empty || unlock.isPending}
            >
              {trying && <Spinner data-icon="inline-start" />}
              {trying ? m.lock_unlocking() : submit}
            </Button>
          )}
        </form.Subscribe>
      </FieldGroup>
    </form>
  );
}

/** Asks who is there before it shows `children`: for what someone who found the app open must not see or do. */
export function ConfirmReader({ children }: { children: React.ReactNode }) {
  const confirm = useConfirmReader();
  return confirm.data ? children : <UnlockForm unlock={confirm} submit={m.lock_new_submit()} />;
}
