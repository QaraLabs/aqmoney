import { WarningIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FieldDescription, FieldGroup } from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { goToServer } from "#/shared/api/aqmoney/go-to-server.ts";
import { m } from "#/shared/i18n/messages.js";

import { aqmoneyErrorMessage } from "../../-lib/error-message.ts";

// The AqMoney sign-in: Sign in and Create account both open the server's own page, so the password
// is never typed into the app.
export function AqMoneySignIn() {
  const go = useMutation({ mutationFn: goToServer });

  return (
    <FieldGroup>
      <FieldDescription>{m.connect_aqmoney_lead()}</FieldDescription>
      {go.error && (
        <Alert variant="destructive" role="alert">
          <WarningIcon />
          <AlertTitle>{m.connect_failed()}</AlertTitle>
          <AlertDescription>{aqmoneyErrorMessage(go.error)}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-3">
        <Button size="lg" disabled={go.isPending} onClick={() => go.mutate({ page: "login" })}>
          {go.isPending && go.variables.page === "login" && <Spinner data-icon="inline-start" />}
          {m.connect_submit()}
        </Button>
        <Button
          variant="outline"
          size="lg"
          disabled={go.isPending}
          onClick={() => go.mutate({ page: "create" })}
        >
          {go.isPending && go.variables.page === "create" && <Spinner data-icon="inline-start" />}
          {m.connect_create_account()}
        </Button>
      </div>
    </FieldGroup>
  );
}
