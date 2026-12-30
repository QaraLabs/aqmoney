import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useSaveUser } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import type { User } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { undoneIfRefused } from "#/components/toast.tsx";

/** The main currency and the day months start on are ZenMoney's own settings, kept on the user's row. */
export function useUserSettings(ledger: Ledger) {
  const save = useSaveUser();
  return (patch: Partial<Pick<User, "currency" | "monthStartDay">>) =>
    undoneIfRefused(save.mutateAsync({ ...ledger.user, ...patch }), m.editor_save_failed());
}
