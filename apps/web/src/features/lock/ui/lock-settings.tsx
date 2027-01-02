import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { useId, useState } from "react";
import { IoLockClosed, IoWarning } from "react-icons/io5";

import { PasswordInput } from "#/components/secret-input.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Alert, AlertDescription } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#/components/ui/dialog.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { unlockLabel } from "#/lib/biometrics.ts";
import { shownError } from "#/lib/field-error.ts";
import { sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { LOCK_AFTER, lockAfter } from "@aqmoney/core/lib/device-preferences.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import {
  useBiometrics,
  useChangePassword,
  useLockNow,
  useSetBiometrics,
} from "@aqmoney/core/shared/lock/use-lock.ts";

import { newPasswordError, NewPasswordField } from "./new-password-field.tsx";
import { ConfirmReader } from "./unlock-form.tsx";

// Settings, Security: when the app locks itself, what opens it, and locking it now. It cannot be turned off.
export function LockSettings() {
  const lock = useLockNow();
  return (
    <Card>
      <CardContent>
        <FieldGroup className="gap-5">
          <LockAfter />
          <ByFace />
          <div className="flex flex-wrap gap-3">
            <ChangePassword />
            <Button
              variant="secondary"
              className="max-sm:w-full"
              disabled={lock.isPending}
              onClick={() => lock.mutate()}
            >
              <IoLockClosed data-icon="inline-start" />
              {m.lock_now()}
            </Button>
          </div>
        </FieldGroup>
      </CardContent>
    </Card>
  );
}

const choices = LOCK_AFTER.map(String);

function LockAfter() {
  const minutes = useSelector(lockAfter.atom);
  const titleId = useId();
  return (
    <Field orientation="responsive" className="justify-between">
      <FieldContent>
        <FieldTitle id={titleId}>{m.lock_after()}</FieldTitle>
        <FieldDescription>{m.lock_after_description()}</FieldDescription>
      </FieldContent>
      <SegmentedControl
        aria-labelledby={titleId}
        value={String(minutes)}
        values={choices}
        onValueChange={(picked) => lockAfter.adopt(Number(picked))}
      >
        {LOCK_AFTER.map((option) => (
          <ToggleGroupItem key={option} value={String(option)}>
            {option === 60 ? m.lock_hour() : m.lock_minutes({ count: option })}
          </ToggleGroupItem>
        ))}
      </SegmentedControl>
    </Field>
  );
}

function ByFace() {
  const biometrics = useBiometrics().data;
  const set = useSetBiometrics();
  // the only way in cannot be turned off
  if ((!biometrics?.available && !biometrics?.on) || biometrics.alone) {
    return null;
  }
  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor="lock-biometrics">{unlockLabel()}</FieldLabel>
        <FieldDescription id="lock-biometrics-description">
          {m.lock_also_description()}
        </FieldDescription>
      </FieldContent>
      <Switch
        id="lock-biometrics"
        aria-describedby="lock-biometrics-description"
        checked={set.isPending ? set.variables : biometrics.on}
        disabled={set.isPending}
        onCheckedChange={(on) =>
          set.mutate(on, {
            onError: () => toast.add({ title: m.lock_also_failed(), type: "error" }),
          })
        }
      />
    </Field>
  );
}

/** Another password, or the first one for an app that a face or a finger opens alone so far. */
function ChangePassword() {
  const [open, setOpen] = useState(false);
  const first = useBiometrics().data?.alone ?? false;
  const title = first ? m.lock_add() : m.lock_change();
  const form = <ChangePasswordForm first={first} title={title} onDone={() => setOpen(false)} />;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="secondary" className="max-sm:w-full" />}>
        {title}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {first && <DialogDescription>{m.lock_add_description()}</DialogDescription>}
        </DialogHeader>
        {first ? <ConfirmReader>{form}</ConfirmReader> : form}
      </DialogContent>
    </Dialog>
  );
}

function ChangePasswordForm({
  first,
  title,
  onDone,
}: {
  first: boolean;
  title: string;
  onDone: () => void;
}) {
  const change = useChangePassword();
  const form = useForm({
    defaultValues: { current: "", next: "" },
    onSubmit: async ({ value }) => {
      const { current, next } = value;
      const changed = await change
        .mutateAsync(first ? { next } : { current, next })
        .catch(() => undefined);
      if (changed) {
        toast.add({ title: m.lock_changed() });
        onDone();
      }
    },
  });
  const wrong = change.data === false && !change.isPending;
  return (
    <form
      noValidate
      className="contents"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldGroup>
        {!first && (
          <form.Field
            name="current"
            validators={{
              onChange: ({ value }) => (value === "" ? m.lock_password_required() : undefined),
            }}
          >
            {(field) => {
              const error = wrong
                ? m.lock_wrong()
                : shownError(field.state.meta, form.state.submissionAttempts);
              return (
                <Field data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor={field.name}>{m.lock_current()}</FieldLabel>
                  <PasswordInput
                    id={field.name}
                    name={field.name}
                    autoComplete="current-password"
                    value={field.state.value}
                    onChange={(event) => {
                      change.reset();
                      field.handleChange(event.target.value);
                    }}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${field.name}-error` : undefined}
                  />
                  {error && <FieldError id={`${field.name}-error`}>{error}</FieldError>}
                </Field>
              );
            }}
          </form.Field>
        )}
        <form.Field name="next" validators={{ onChange: newPasswordError }}>
          {(field) => (
            <NewPasswordField
              name={field.name}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              error={shownError(field.state.meta, form.state.submissionAttempts)}
            />
          )}
        </form.Field>
        {change.error && (
          <Alert variant="destructive" role="alert">
            <IoWarning />
            <AlertDescription>{sessionErrorMessage(change.error)}</AlertDescription>
          </Alert>
        )}
      </FieldGroup>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>{m.cancel()}</DialogClose>
        <Button type="submit" disabled={change.isPending}>
          {change.isPending && <Spinner data-icon="inline-start" />}
          {title}
        </Button>
      </DialogFooter>
    </form>
  );
}
