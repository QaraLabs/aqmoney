import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";
import { IoWarning } from "react-icons/io5";

import { CurrencyCombobox } from "#/components/currency-combobox.tsx";
import { ZenMoneyTokenInput } from "#/components/secret-input.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { RestoreBackup } from "#/features/restore-backup/index.ts";
import { MirrorCheckbox } from "#/features/zenmoney-link/index.ts";
import { shownError } from "#/lib/field-error.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { firstCurrency, useDictionary } from "@aqmoney/core/connect/dictionary.ts";
import type { Dictionary } from "@aqmoney/core/connect/dictionary.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { useEnableMirror, useStartAccount } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import type { SignIn } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { mirrorErrorMessage } from "@aqmoney/core/zenmoney-link/error-message.ts";

import { StepPage } from "./step-page.tsx";

const SOURCES = ["nothing", "zenmoney", "backup"] as const;

interface FormProps {
  signIn: Required<SignIn>;
  /** The main currency: a copy brings its own, and until then the account has the likeliest. */
  currency: number;
}

// What a new account starts with: the usual categories, a copy of a ZenMoney account, or a backup. All of it happens on
// this device, and the account opens when it is done.
export function StartAccount({ signIn, onBack }: { signIn: Required<SignIn>; onBack: () => void }) {
  const [source, setSource] = useState<(typeof SOURCES)[number]>("nothing");
  const dictionary = useDictionary(signIn);
  return (
    <StepPage title={m.create_title()} description={m.create_description()} onBack={onBack}>
      {dictionary.error && (
        <Alert variant="destructive" role="alert">
          <IoWarning />
          <AlertDescription>{aqmoneyErrorMessage(dictionary.error)}</AlertDescription>
        </Alert>
      )}
      {dictionary.data && (
        <FieldGroup>
          <SegmentedControl
            aria-label={m.create_title()}
            values={SOURCES}
            value={source}
            onValueChange={setSource}
            className="w-full"
          >
            <ToggleGroupItem value="nothing" className="min-w-0 flex-1">
              {m.create_from_nothing()}
            </ToggleGroupItem>
            <ToggleGroupItem value="zenmoney" className="min-w-0 flex-1">
              {m.connect_backend_zenmoney()}
            </ToggleGroupItem>
            <ToggleGroupItem value="backup" className="min-w-0 flex-1">
              {m.create_from_backup()}
            </ToggleGroupItem>
          </SegmentedControl>
          <Source source={source} signIn={signIn} dictionary={dictionary.data} />
        </FieldGroup>
      )}
    </StepPage>
  );
}

function Source({
  source,
  signIn,
  dictionary,
}: {
  source: (typeof SOURCES)[number];
  signIn: Required<SignIn>;
  dictionary: Dictionary;
}) {
  const locale = useSelector(localeAtom);
  const [currency, setCurrency] = useState(() =>
    firstCurrency(dictionary, locale, navigator.languages),
  );
  switch (source) {
    case "zenmoney":
      return <FromZenMoney signIn={signIn} currency={currency} />;
    case "backup":
      return <FromBackup signIn={signIn} currency={currency} />;
    default:
      return (
        <FromNothing
          signIn={signIn}
          currency={currency}
          instruments={dictionary.instruments}
          onCurrency={setCurrency}
        />
      );
  }
}

function FromNothing({
  signIn,
  currency,
  instruments,
  onCurrency,
}: FormProps & Pick<Dictionary, "instruments"> & { onCurrency: (currency: number) => void }) {
  const start = useStartAccount();
  const language = useSelector(localeAtom);
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="main-currency">{m.settings_main_currency()}</FieldLabel>
        <CurrencyCombobox
          id="main-currency"
          instruments={instruments}
          value={currency}
          onValueChange={onCurrency}
        />
      </Field>
      {start.error && <Failed title={m.create_failed()} error={start.error} />}
      <Button
        size="lg"
        disabled={start.isPending}
        onClick={() => start.mutate({ signIn, currency, language })}
      >
        {start.isPending && <Spinner data-icon="inline-start" />}
        {start.isPending ? m.create_submitting() : m.connect_create_account()}
      </Button>
    </FieldGroup>
  );
}

// The token goes from this device to ZenMoney alone, and is kept here only when the reader ticks Also write to ZenMoney,
// which is offered where the token is at hand.
function FromZenMoney({ signIn, currency }: FormProps) {
  const start = useStartAccount();
  const enableMirror = useEnableMirror();
  const language = useSelector(localeAtom);
  const form = useForm({
    defaultValues: { token: "", mirror: false },
    onSubmit: async ({ value }) => {
      const zenmoneyToken = value.token.trim();
      const opened = await start.mutateAsync({ signIn, currency, language, zenmoneyToken }).then(
        () => true,
        () => false,
      );
      // the account is open now and the screen is leaving: a refusal can only be a toast, and Settings still offers it
      if (opened && value.mirror) {
        await enableMirror.mutateAsync(zenmoneyToken).catch((error: unknown) =>
          toast.add({
            title: m.mirror_enable_failed(),
            description: mirrorErrorMessage(error),
            type: "error",
          }),
        );
      }
    },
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
        <FieldDescription>{m.import_description()}</FieldDescription>
        <form.Field
          name="token"
          validators={{
            onChange: ({ value }) => (value.trim() === "" ? m.connect_token_required() : undefined),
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
                  disabled={start.isPending}
                />
                {error && <FieldError>{error}</FieldError>}
              </Field>
            );
          }}
        </form.Field>
        <form.Field name="mirror">
          {(field) => (
            <MirrorCheckbox
              id="import-mirror"
              checked={field.state.value}
              disabled={start.isPending}
              onCheckedChange={field.handleChange}
            />
          )}
        </form.Field>
        {start.error && <Failed title={m.import_failed()} error={start.error} />}
        <Button type="submit" size="lg" disabled={start.isPending}>
          {start.isPending && <Spinner data-icon="inline-start" />}
          {start.isPending ? m.import_submitting() : m.import_submit()}
        </Button>
      </FieldGroup>
    </form>
  );
}

function FromBackup({ signIn, currency }: FormProps) {
  const start = useStartAccount();
  const language = useSelector(localeAtom);
  return (
    <RestoreBackup
      restore={(backup) => start.mutateAsync({ signIn, currency, language, backup })}
    />
  );
}

function Failed({ title, error }: { title: string; error: unknown }) {
  return (
    <Alert variant="destructive" role="alert">
      <IoWarning />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{aqmoneyErrorMessage(error)}</AlertDescription>
    </Alert>
  );
}
