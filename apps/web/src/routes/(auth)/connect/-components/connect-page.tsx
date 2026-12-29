import { useForm } from "@tanstack/react-form";
import { getRouteApi, Link } from "@tanstack/react-router";
import { IoWarning } from "react-icons/io5";

import { SegmentedControl } from "#/components/segmented-control.tsx";

import { ZenMoneyTokenInput } from "#/components/zenmoney-token-input.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { shownError } from "#/lib/field-error.ts";
import { useConnect } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { sessionErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { AqMoneySignIn } from "./aqmoney-sign-in.tsx";
import { OwnServerSignIn } from "./own-server-sign-in.tsx";

const TOKEN_PAGE = "https://zerro.app/token";
const authRoute = getRouteApi("/(auth)");
const connectRoute = getRouteApi("/(auth)/connect/");
const BACKENDS = ["zenmoney", "aqmoney", "server"] as const;

// Sign in: where the data is kept, ZenMoney or an AqMoney server, then that one's sign-in, then
// the demo as a quiet line. The choice is in the URL, so a reload or Back from the server keeps it.
export function ConnectPage() {
  const { redirect: returnTo } = authRoute.useSearch();
  const { backend = "zenmoney" } = connectRoute.useSearch();
  const navigate = connectRoute.useNavigate();

  return (
    <>
      <h1 className="type-headline">{m.connect_title()}</h1>
      <FieldGroup>
        <SegmentedControl
          aria-label={m.connect_backend_label()}
          values={BACKENDS}
          value={backend}
          onValueChange={(next) =>
            void navigate({
              search: (prev) => ({ ...prev, backend: next === "zenmoney" ? undefined : next }),
              replace: true,
            })
          }
          className="w-full"
        >
          <ToggleGroupItem value="zenmoney" className="min-w-0 flex-1">
            {m.connect_backend_zenmoney()}
          </ToggleGroupItem>
          <ToggleGroupItem value="aqmoney" className="min-w-0 flex-1">
            {m.connect_backend_aqmoney()}
          </ToggleGroupItem>
          <ToggleGroupItem value="server" className="min-w-0 flex-1">
            {m.connect_backend_server()}
          </ToggleGroupItem>
        </SegmentedControl>
        {backend === "zenmoney" && <ZenMoneySignIn />}
        {backend === "aqmoney" && <AqMoneySignIn />}
        {backend === "server" && <OwnServerSignIn />}
        <FieldDescription className="text-center">
          {m.connect_demo_lead()}{" "}
          <Link to="/demo" search={{ redirect: returnTo }}>
            {m.connect_demo_link()}
          </Link>
        </FieldDescription>
      </FieldGroup>
    </>
  );
}

// The ZenMoney token form, then signing in through ZenMoney, which is not built yet and shows as a
// disabled button.
function ZenMoneySignIn() {
  const connect = useConnect();

  const form = useForm({
    defaultValues: { token: "" },
    onSubmit: async ({ value }) => {
      // the session opens on success and the layout moves on; a failure shows below the form
      await connect.mutateAsync({ token: value.token.trim() }).catch(() => {});
    },
  });

  return (
    <>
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
              onChange: ({ value }) =>
                value.trim() === "" ? m.connect_token_required() : undefined,
            }}
          >
            {(field) => {
              const error = shownError(field.state.meta, form.state.submissionAttempts);
              return (
                <Field data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor={field.name}>{m.connect_token_label()}</FieldLabel>
                  <ZenMoneyTokenInput
                    id={field.name}
                    name={field.name}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                    disabled={connect.isPending}
                  />
                  {error ? (
                    <FieldError>{error}</FieldError>
                  ) : (
                    <FieldDescription>
                      {m.connect_token_help()}{" "}
                      <a href={TOKEN_PAGE} target="_blank" rel="noreferrer">
                        zerro.app/token
                      </a>
                    </FieldDescription>
                  )}
                </Field>
              );
            }}
          </form.Field>
          {connect.error && (
            <Alert variant="destructive" role="alert">
              <IoWarning />
              <AlertTitle>{m.connect_failed()}</AlertTitle>
              <AlertDescription>{sessionErrorMessage(connect.error)}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" size="lg" disabled={connect.isPending}>
            {connect.isPending && <Spinner data-icon="inline-start" />}
            {connect.isPending ? m.connect_submitting() : m.connect_submit()}
          </Button>
        </FieldGroup>
      </form>
      <FieldSeparator>{m.connect_or()}</FieldSeparator>
      <Button variant="outline" size="lg" disabled>
        {m.connect_zenmoney()}
        <Badge variant="outline">{m.connect_soon()}</Badge>
      </Button>
    </>
  );
}
