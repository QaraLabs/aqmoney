import { IoWarning } from "react-icons/io5";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import { UnreachableServerError } from "@aqmoney/core/shared/api/aqmoney/server-address.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** Why an account did not open; nothing without an `error`. */
export function SignInFailed({ error }: { error: Error | null }) {
  return (
    error && (
      <Alert variant="destructive" role="alert">
        <IoWarning />
        <AlertTitle>{m.connect_failed()}</AlertTitle>
        <AlertDescription>
          {error instanceof UnreachableServerError
            ? m.connect_server_unreachable({ origin: location.origin })
            : aqmoneyErrorMessage(error)}
        </AlertDescription>
      </Alert>
    )
  );
}
