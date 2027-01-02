import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { IoFingerPrint, IoWarning } from "react-icons/io5";

import { AuthLayout } from "#/components/auth-layout.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldGroup } from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { protectLabel, protectTitle } from "#/lib/biometrics.ts";
import { shownError } from "#/lib/field-error.ts";
import { forgetPasskey, makeAccountPasskey } from "#/lib/passkey.ts";
import { aqmoneyErrorMessage, sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { useAddPasskey } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import {
  useBiometrics,
  useProtect,
  useProtectsAccount,
} from "@aqmoney/core/shared/lock/use-lock.ts";

import { newPasswordError, NewPasswordField } from "./new-password-field.tsx";

// What opens the app on this device, chosen once: after the first sign-in on it, and by a reader whose data an earlier
// version kept here without a lock. A face or a finger where there is one, else a password. The app does not open before.
export function ProtectScreen() {
  const biometrics = useBiometrics();
  const [byPassword, setByPassword] = useState(false);
  // known in a moment
  if (biometrics.isPending) {
    return <AuthLayout>{null}</AuthLayout>;
  }
  return (
    <AuthLayout>
      {biometrics.data?.available && !byPassword ? (
        <ByFace onPassword={() => setByPassword(true)} />
      ) : (
        <ByPassword />
      )}
    </AuthLayout>
  );
}

// An AqMoney account gets a passkey that signs in to it on the next device too; ZenMoney has one for this device alone.
function ByFace({ onPassword }: { onPassword: () => void }) {
  const account = useProtectsAccount();
  const protect = useProtect();
  const save = useAddPasskey();
  const turnOn = useMutation({
    mutationFn: async (): Promise<boolean> => {
      if (!account) {
        return protect.mutateAsync({ biometrics: true });
      }
      const made = await makeAccountPasskey({ platform: true });
      if (!made) {
        return false;
      }
      try {
        await protect.mutateAsync({ biometrics: made.lock });
      } catch (error) {
        await forgetPasskey(made.id);
        throw error;
      }
      // the app is open now, and this screen is gone
      await save(made).catch((error: unknown) =>
        toast.add({
          title: m.passkey_add_failed(),
          description: aqmoneyErrorMessage(error),
          type: "error",
        }),
      );
      return true;
    },
    networkMode: "always",
  });
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="type-headline">{protectTitle()}</h1>
        <p className="text-muted-foreground">
          {account ? m.protect_description() : m.protect_description_here()}
        </p>
      </div>
      <div className="flex flex-col gap-3">
        {(turnOn.error || turnOn.data === false) && (
          <Alert variant="destructive" role="alert">
            <IoWarning />
            <AlertDescription>{m.protect_failed()}</AlertDescription>
          </Alert>
        )}
        <Button size="lg" autoFocus disabled={turnOn.isPending} onClick={() => turnOn.mutate()}>
          {turnOn.isPending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <IoFingerPrint data-icon="inline-start" />
          )}
          {protectLabel()}
        </Button>
        <Button
          variant="quiet"
          className="self-center"
          disabled={turnOn.isPending}
          onClick={onPassword}
        >
          {m.protect_with_password()}
        </Button>
      </div>
    </>
  );
}

function ByPassword() {
  const protect = useProtect();
  const form = useForm({
    defaultValues: { password: "" },
    onSubmit: ({ value }) =>
      protect.mutateAsync({ password: value.password, biometrics: false }).catch(() => {}),
  });
  return (
    <>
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
    </>
  );
}
