import { IoWarning } from "react-icons/io5";
import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useSelector } from "@tanstack/react-store";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { ownServer } from "@aqmoney/core/lib/device-preferences.ts";
import { shownError } from "#/lib/field-error.ts";
import {
  parseServerAddress,
  serverAnswers,
} from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import { goToServer } from "#/shared/api/aqmoney/go-to-server.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";

class UnreachableError extends Error {}

// Sign in to the reader's own AqMoney server: its address, then that server's own page. The address
// is asked whether it answers first, so a typo shows here and not as the browser's error page.
export function OwnServerSignIn() {
  const saved = useSelector(ownServer.atom);
  const go = useMutation({
    mutationFn: async ({ server, page }: { server: string; page: "login" | "create" }) => {
      if (!(await serverAnswers(server))) {
        throw new UnreachableError();
      }
      ownServer.set(server);
      await goToServer({ server, page });
    },
  });
  const form = useForm({
    defaultValues: { server: saved },
    onSubmitMeta: { page: "login" as "login" | "create" },
    onSubmit: async ({ value, meta }) => {
      const server = parseServerAddress(value.server);
      // a failure shows below the form
      if (server) {
        await go.mutateAsync({ server, page: meta.page }).catch(() => {});
      }
    },
  });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit({ page: "login" });
      }}
    >
      <FieldGroup>
        <FieldDescription>{m.connect_server_lead()}</FieldDescription>
        <form.Field
          name="server"
          validators={{
            onChange: ({ value }) =>
              parseServerAddress(value) ? undefined : m.connect_server_invalid(),
          }}
        >
          {(field) => {
            const error = shownError(field.state.meta, form.state.submissionAttempts);
            return (
              <Field data-invalid={error ? true : undefined}>
                <FieldLabel htmlFor={field.name}>{m.connect_server_label()}</FieldLabel>
                <Input
                  id={field.name}
                  name={field.name}
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="money.example.com"
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  aria-invalid={error ? true : undefined}
                  disabled={go.isPending}
                />
                {error ? (
                  <FieldError>{error}</FieldError>
                ) : (
                  <FieldDescription>{m.connect_server_help()}</FieldDescription>
                )}
              </Field>
            );
          }}
        </form.Field>
        {go.error && (
          <Alert variant="destructive" role="alert">
            <IoWarning />
            <AlertTitle>{m.connect_failed()}</AlertTitle>
            <AlertDescription>
              {go.error instanceof UnreachableError
                ? m.connect_server_unreachable({ origin: location.origin })
                : aqmoneyErrorMessage(go.error)}
            </AlertDescription>
          </Alert>
        )}
        <div className="flex flex-col gap-3">
          <Button type="submit" size="lg" disabled={go.isPending}>
            {go.isPending && go.variables.page === "login" && <Spinner data-icon="inline-start" />}
            {m.connect_submit()}
          </Button>
          <Button
            variant="outline"
            size="lg"
            disabled={go.isPending}
            onClick={() => void form.handleSubmit({ page: "create" })}
          >
            {go.isPending && go.variables.page === "create" && <Spinner data-icon="inline-start" />}
            {m.connect_create_account()}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
