import { useRouter } from "expo-router";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { otherHolder } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { tap } from "./haptics.ts";

/** The reader can say what it holds: not on a closed account, another member's, or the one debts are kept on. */
export const canSetBalance = (account: Account, { users, user }: Ledger): boolean =>
  !account.archive && account.type !== "debt" && otherHolder(account, users, user.id) === undefined;

/**
 * What holding an account does: its settings open, for VoiceOver as an action of its own. Nothing on another member's,
 * which only they can change.
 */
export function useAccountSettings({ users, user }: Ledger) {
  const router = useRouter();
  return (account: Account) => {
    if (otherHolder(account, users, user.id) !== undefined) {
      return {};
    }
    const open = () => {
      tap();
      router.push({ pathname: "/account/[id]", params: { id: account.id } });
    };
    return {
      onLongPress: open,
      accessibilityActions: [{ name: "settings", label: m.account_edit() }],
      onAccessibilityAction: open,
    };
  };
}
