import { useSelector } from "@tanstack/react-store";

import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuTrigger,
} from "#/components/ui/context-menu.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { transactionAccount } from "@aqmoney/core/lib/device-preferences.ts";
import { otherHolder } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/**
 * The menu on a right-click on an account: whether new transactions start on it, the same choice as
 * Default account in Settings. None on an account they cannot start on: closed, or another member's.
 */
export function AccountMenu({
  account,
  ledger,
  children,
}: {
  account: Account;
  ledger: Ledger;
  children: React.ReactNode;
}) {
  const configured = useSelector(transactionAccount.atom);
  if (account.archive || otherHolder(account, ledger.users, ledger.user.id) !== undefined) {
    return children;
  }
  return (
    <ContextMenu>
      <ContextMenuTrigger>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuCheckboxItem
          checked={configured === account.id}
          closeOnClick={false}
          onCheckedChange={(on) => transactionAccount.set(on ? account.id : "")}
        >
          {m.account_use_for_new()}
        </ContextMenuCheckboxItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
