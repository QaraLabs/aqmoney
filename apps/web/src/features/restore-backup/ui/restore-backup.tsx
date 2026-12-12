import { WarningIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Field, FieldDescription, FieldError, FieldTitle } from "#/components/ui/field.tsx";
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
  const titleId = useId();
  const fileNameId = useId();
  const input = useRef<HTMLInputElement>(null);
  // A preview is absent while the file is read and null if it cannot be used.
  const [selection, setSelection] = useState<{ file: File; preview?: BackupPreview | null }>();
  const preview = selection?.preview;
  const restoring = useMutation({ mutationFn: restore, onSuccess: onRestored });
  const busy = disabled || restoring.isPending;

  const selectFile = async (file: File | undefined) => {
    restoring.reset();
    setSelection(file ? { file } : undefined);
    if (!file) return;
    const parsed = await file.text().then(readBackup, () => null);
    // An earlier read must not replace the preview for a more recently selected file.
    setSelection((current) =>
      current?.file === file ? { file, preview: parsed ?? null } : current,
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <FieldDescription>{m.restore_description()}</FieldDescription>
      <Field aria-labelledby={titleId} data-invalid={preview === null ? true : undefined}>
        <FieldTitle id={titleId}>{m.restore_choose()}</FieldTitle>
        <Button
          type="button"
          variant="outline"
          className="self-start"
          disabled={busy}
          aria-describedby={fileNameId}
          onClick={() => input.current?.click()}
        >
          {m.restore_pick_file()}
        </Button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          disabled={busy}
          hidden
          onChange={(event) => void selectFile(event.target.files?.[0])}
        />
        <FieldDescription id={fileNameId} role="status" className="wrap-anywhere">
          {selection ? <bdi>{selection.file.name}</bdi> : m.restore_no_file()}
        </FieldDescription>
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
        disabled={!preview || busy}
        onClick={() => preview && restoring.mutate(preview.file)}
      >
        {restoring.isPending && <Spinner data-icon="inline-start" />}
        {restoring.isPending ? m.restore_submitting() : m.restore_submit()}
      </Button>
    </div>
  );
}
