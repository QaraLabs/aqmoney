import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useBackend, useRestoreBackup } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { RestoreBackup } from "./restore-backup.tsx";

export function RestoreBackupCard() {
  const restore = useRestoreBackup();
  const backend = useBackend();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.restore_heading()}</CardTitle>
      </CardHeader>
      <CardContent>
        <RestoreBackup
          description={backend === "zenmoney" ? m.restore_zenmoney_description() : undefined}
          restore={async (file) => {
            await restore.mutateAsync(file);
          }}
          onRestored={() => toast.add({ title: m.restore_done(), type: "success" })}
        />
      </CardContent>
    </Card>
  );
}
