import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useRestoreBackup } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { RestoreBackup } from "./restore-backup.tsx";

// Settings, for an account kept on an AqMoney server: restore a backup into it. Only an account that holds nothing but
// its starter data takes one, so a person who started from scratch can still bring a backup over.
export function RestoreBackupCard() {
  const restore = useRestoreBackup();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.restore_heading()}</CardTitle>
      </CardHeader>
      <CardContent>
        <RestoreBackup
          restore={(file) => restore.mutateAsync(file)}
          onRestored={() => toast.add({ title: m.restore_done(), type: "success" })}
        />
      </CardContent>
    </Card>
  );
}
