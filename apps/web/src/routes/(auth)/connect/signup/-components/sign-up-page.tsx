import { WarningIcon } from "@phosphor-icons/react";
import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { shownError } from "#/lib/field-error.ts";
import { localeAtom } from "#/lib/locale.ts";
import { SIGNUP_CURRENCIES, signUp } from "#/shared/api/aqmoney/account.ts";
import { m } from "#/shared/i18n/messages.js";

import { aqmoneyErrorMessage } from "../../../-lib/error-message.ts";
import { goToServerSignIn } from "../../../-lib/go-to-server-sign-in.ts";

const route = getRouteApi("/(auth)/connect/signup/");
const MIN_PASSWORD = 8;

// A new account on an AqMoney server: login, password and main currency. Once the server has made
// it, the reader signs in on the server's own page as with any account, and comes back to the
// choice of importing from ZenMoney or starting empty.
export function SignUpPage() {
  const { server } = route.useSearch();
  const locale = useSelector(localeAtom);
  const names = new Intl.DisplayNames([locale], { type: "currency" });
  const currencies = SIGNUP_CURRENCIES.map((code) => ({
    value: code,
    label: `${code} · ${names.of(code) ?? code}`,
  }));

  const create = useMutation({
    mutationFn: async (input: { login: string; password: string; currency: string }) => {
      await signUp(server, input);
      await goToServerSignIn(server, true);
    },
  });

  const form = useForm({
    defaultValues: { login: "", password: "", currency: "KZT" },
    onSubmit: async ({ value }) => {
      // a failure shows below the form
      await create.mutateAsync({ ...value, login: value.login.trim() }).catch(() => {});
    },
  });

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="type-headline">{m.signup_title()}</h1>
        <p className="text-muted-foreground">{m.signup_lead({ server: new URL(server).host })}</p>
      </div>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.Field
            name="login"
            validators={{
              onChange: ({ value }) =>
                value.trim() === "" ? m.signup_login_required() : undefined,
            }}
          >
            {(field) => {
              const error = shownError(field.state.meta, form.state.submissionAttempts);
              return (
                <Field data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor={field.name}>{m.signup_login_label()}</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                    disabled={create.isPending}
                  />
                  {error && <FieldError>{error}</FieldError>}
                </Field>
              );
            }}
          </form.Field>
          <form.Field
            name="password"
            validators={{
              onChange: ({ value }) =>
                value.length < MIN_PASSWORD ? m.signup_password_short() : undefined,
            }}
          >
            {(field) => {
              const error = shownError(field.state.meta, form.state.submissionAttempts);
              return (
                <Field data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor={field.name}>{m.signup_password_label()}</FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    type="password"
                    autoComplete="new-password"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                    disabled={create.isPending}
                  />
                  {error ? (
                    <FieldError>{error}</FieldError>
                  ) : (
                    <FieldDescription>{m.signup_password_short()}</FieldDescription>
                  )}
                </Field>
              );
            }}
          </form.Field>
          <form.Field name="currency">
            {(field) => (
              <Field>
                <FieldLabel htmlFor={field.name}>{m.signup_currency_label()}</FieldLabel>
                <Select
                  items={currencies}
                  value={field.state.value}
                  onValueChange={(next: string | null) => next && field.handleChange(next)}
                  disabled={create.isPending}
                >
                  <SelectTrigger id={field.name} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {currencies.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            )}
          </form.Field>
          {create.error && (
            <Alert variant="destructive" role="alert">
              <WarningIcon />
              <AlertTitle>{m.signup_failed()}</AlertTitle>
              <AlertDescription>{aqmoneyErrorMessage(create.error)}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" size="lg" disabled={create.isPending}>
            {create.isPending && <Spinner data-icon="inline-start" />}
            {create.isPending ? m.signup_submitting() : m.signup_submit()}
          </Button>
          <FieldDescription className="text-center">
            {m.signup_have_account()}{" "}
            <Link to="/connect" search={{ backend: "aqmoney", server }}>
              {m.signup_sign_in()}
            </Link>
          </FieldDescription>
        </FieldGroup>
      </form>
    </>
  );
}
