import { WarningIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { readBackup, type BackupPreview } from "#/lib/backup-file.ts";
import { m } from "#/shared/i18n/messages.js";

import { restoreErrorMessage } from "../lib/error-message.ts";

// A backup file from Settings → Export, written into an AqMoney account that is new. The file is read here and shown as
// counts; it goes to the server only when the reader confirms, and the server refuses an account that holds data.
export function RestoreBackup({
  restore,
  disabled = false,
  onRestored,
}: {
  restore: (file: BackupPreview["file"]) => Promise<unknown>;
  disabled?: boolean;
  /** The data is in. */
  onRestored?: () => void;
}) {
  // undefined: no file chosen; null: the chosen file is not a backup
  const [preview, setPreview] = useState<BackupPreview | null | undefined>(undefined);
  const restoring = useMutation({ mutationFn: restore, onSuccess: onRestored });

  return (
    <div className="flex flex-col gap-4">
      <FieldDescription>{m.restore_description()}</FieldDescription>
      <Field data-invalid={preview === null ? true : undefined}>
        <FieldLabel htmlFor="restore-file">{m.restore_choose()}</FieldLabel>
        <Input
          id="restore-file"
          type="file"
          accept="application/json,.json"
          disabled={disabled || restoring.isPending}
          aria-invalid={preview === null ? true : undefined}
          onChange={(event) => {
            restoring.reset();
            const chosen = event.target.files?.[0];
            if (!chosen) return setPreview(undefined);
            void chosen.text().then((text) => setPreview(readBackup(text) ?? null));
          }}
        />
        {preview === null && <FieldError>{m.restore_error_file()}</FieldError>}
        {preview && (
          <FieldDescription>
            {m.restore_summary({
              accounts: preview.accounts,
              categories: preview.categories,
              payees: preview.payees,
              transactions: preview.transactions,
            })}
          </FieldDescription>
        )}
      </Field>
      {restoring.error && (
        <Alert variant="destructive" role="alert">
          <WarningIcon />
          <AlertTitle>{m.restore_failed()}</AlertTitle>
          <AlertDescription>{restoreErrorMessage(restoring.error)}</AlertDescription>
        </Alert>
      )}
      <Button
        size="lg"
        disabled={!preview || disabled || restoring.isPending}
        onClick={() => preview && restoring.mutate(preview.file)}
      >
        {restoring.isPending && <Spinner data-icon="inline-start" />}
        {restoring.isPending ? m.restore_submitting() : m.restore_submit()}
      </Button>
    </div>
  );
}
