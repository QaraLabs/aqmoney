import { WarningIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldDescription, FieldError, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { readBackup, type BackupPreview } from "#/lib/backup-file.ts";
import { importBackup } from "#/shared/api/aqmoney/account.ts";
import { m } from "#/shared/i18n/messages.js";

import { aqmoneyErrorMessage } from "../../../-lib/error-message.ts";

// A new AqMoney account, signed in: write a backup file from Settings → Export into it. The file is read here, shown as
// counts, and sent to the server only when the reader confirms; the server refuses an account that already has data.
export function RestoreBackup({
  server,
  accessToken,
  disabled,
  onRestored,
}: {
  server: string;
  accessToken: string;
  disabled: boolean;
  /** The data is in: open the account. */
  onRestored: () => void;
}) {
  // undefined: no file chosen; null: the chosen file is not a backup
  const [preview, setPreview] = useState<BackupPreview | null | undefined>(undefined);
  const restoring = useMutation({
    mutationFn: (file: BackupPreview["file"]) => importBackup(server, accessToken, file),
    onSuccess: onRestored,
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h2 className="type-title">{m.restore_heading()}</h2>
        <FieldDescription>
          {m.restore_description({ server: new URL(server).host })}
        </FieldDescription>
      </div>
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
          <AlertDescription>{aqmoneyErrorMessage(restoring.error)}</AlertDescription>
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
