import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { Alert, AlertDescription } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldDescription, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { useBankSync } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { bankErrorMessage } from "./bank-error-message.ts";

export function BankSync({ connection }: { connection: string }) {
  const { start, job, jobError, answer } = useBankSync(connection);
  const running = start.isPending || job?.state === "running" || job?.state === "input";
  const failed = start.error ?? jobError ?? answer.error;
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="secondary"
        className="self-start"
        disabled={running}
        onClick={() => start.mutate()}
      >
        {running ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <ArrowsClockwiseIcon data-icon="inline-start" />
        )}
        {m.banks_sync()}
      </Button>
      {job?.state === "input" && job.prompt?.inputType === "files" && (
        <Files
          key={job.prompt.id}
          id={`prompt-${connection}`}
          onAnswer={(value) => answer.mutate({ promptId: job.prompt?.id ?? 0, value })}
        />
      )}
      {job?.state === "input" && job.prompt && job.prompt.inputType !== "files" && (
        <Question
          key={job.prompt.id}
          id={`prompt-${connection}`}
          message={job.prompt.message}
          numeric={job.prompt.inputType.toLowerCase().includes("number")}
          onAnswer={(value) => answer.mutate({ promptId: job.prompt?.id ?? 0, value })}
        />
      )}
      <div aria-live="polite">
        {job?.summary && (
          <p>
            {m.banks_done({
              created: job.summary.transactionsCreated,
              updated: job.summary.transactionsUpdated,
              duplicates: job.summary.duplicates,
            })}
          </p>
        )}
      </div>
      {(job?.error || failed) && (
        <Alert variant="destructive" role="alert">
          {/* a plugin's failure is told in the bank's own words */}
          <AlertDescription>{job?.error?.message ?? bankErrorMessage(failed)}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

const base64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** The statements a bank's plugin reads, sent as soon as they are picked. */
function Files({ id, onAnswer }: { id: string; onAnswer: (value: string | null) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Field>
        <FieldLabel htmlFor={id}>{m.banks_files()}</FieldLabel>
        <Input
          id={id}
          type="file"
          accept="application/pdf"
          multiple
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            if (files.length === 0) return;
            void Promise.all(files.map(base64)).then((read) => onAnswer(JSON.stringify(read)));
          }}
        />
        <FieldDescription>{m.banks_files_description()}</FieldDescription>
      </Field>
      <Button type="button" variant="ghost" className="self-start" onClick={() => onAnswer(null)}>
        {m.cancel()}
      </Button>
    </div>
  );
}

function Question({
  id,
  message,
  numeric,
  onAnswer,
}: {
  id: string;
  message: string;
  numeric: boolean;
  onAnswer: (value: string | null) => void;
}) {
  const [value, setValue] = useState("");
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onAnswer(value);
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>{message}</FieldLabel>
        <Input
          id={id}
          autoComplete="one-time-code"
          inputMode={numeric ? "numeric" : "text"}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit">{m.banks_answer()}</Button>
        <Button type="button" variant="ghost" onClick={() => onAnswer(null)}>
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
}
