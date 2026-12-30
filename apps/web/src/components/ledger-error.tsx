import { IoWarning } from "react-icons/io5";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useSyncNow } from "@aqmoney/core/shared/api/zenmoney/sync.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** In place of a page whose data could not be read: why, and Retry. */
export function LedgerError({ code }: { code: Parameters<typeof syncErrorMessage>[0] }) {
  const syncNow = useSyncNow();
  return (
    <Alert variant="destructive" className="max-sm:my-4">
      <IoWarning />
      <AlertTitle>{m.region_error_title()}</AlertTitle>
      <AlertDescription>{syncErrorMessage(code)}</AlertDescription>
      <AlertAction>
        <Button variant="secondary" size="sm" onClick={() => syncNow.mutate()}>
          {m.sync_retry()}
        </Button>
      </AlertAction>
    </Alert>
  );
}
