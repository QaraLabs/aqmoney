import { useMutation } from "@tanstack/react-query";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { useState } from "react";
import { View } from "react-native";

import { readBackup } from "@aqmoney/core/lib/backup-file.ts";
import type { BackupPreview } from "@aqmoney/core/lib/backup-file.ts";
import { restoreErrorMessage } from "@aqmoney/core/restore-backup/error-message.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { Notice } from "#/components/notice.tsx";
import { AppText } from "#/components/text.tsx";

/** Reads and previews a backup file on the phone before the reader confirms the restore. */
export function RestoreBackup({
  description = m.restore_description(),
  restore,
  disabled = false,
  onRestored,
}: {
  description?: string | undefined;
  restore: (file: BackupPreview["file"]) => Promise<void>;
  disabled?: boolean;
  onRestored: () => void;
}) {
  // `preview` is null for a file that is not a backup
  const [picked, setPicked] = useState<{ name: string; preview: BackupPreview | null } | null>(
    null,
  );
  const restoring = useMutation({ mutationFn: restore, onSuccess: onRestored });
  const busy = disabled || restoring.isPending;
  const preview = picked?.preview;

  const pick = async () => {
    // iOS copies the file into the app's inbox; a second copy in the cache is not needed
    const [asset] =
      (await getDocumentAsync({ type: "application/json", copyToCacheDirectory: false })).assets ??
      [];
    if (!asset) {
      return;
    }
    restoring.reset();
    // the copy holds finance data, so it goes as soon as it is read
    const copy = new File(asset.uri);
    const text = await copy.text().catch(() => "");
    copy.delete();
    setPicked({ name: asset.name, preview: readBackup(text) ?? null });
  };

  return (
    <View style={{ gap: 12 }}>
      <AppText size="label" tone="muted">
        {description}
      </AppText>
      <Button
        variant="secondary"
        icon="document"
        disabled={busy}
        onPress={() =>
          void pick().catch(() => setPicked({ name: m.restore_choose(), preview: null }))
        }
      >
        {picked?.name ?? m.restore_pick_file()}
      </Button>
      {picked && !preview && <Notice>{m.restore_error_file()}</Notice>}
      {preview && (
        <AppText size="label" tone="muted">
          {m.restore_summary({
            accounts: preview.accounts,
            categories: preview.categories,
            payees: preview.payees,
            transactions: preview.transactions,
          })}
        </AppText>
      )}
      {restoring.error && (
        <Notice title={m.restore_failed()}>{restoreErrorMessage(restoring.error)}</Notice>
      )}
      {preview && (
        <Button
          busy={restoring.isPending}
          disabled={busy}
          onPress={() => restoring.mutate(preview.file)}
        >
          {restoring.isPending ? m.restore_submitting() : m.restore_submit()}
        </Button>
      )}
    </View>
  );
}
