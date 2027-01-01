import { useRef, useState } from "react";
import { IoAdd, IoPieChart } from "react-icons/io5";

import { Button } from "#/components/ui/button.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { useAccountsPanel } from "@aqmoney/core/accounts-panel/use-accounts-panel.ts";
import { useLedger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useNewAccount } from "./account-new-dialog.tsx";
import { AccountsList } from "./accounts-list.tsx";
import { AccountsReportDialog } from "./accounts-report-dialog.tsx";

/** Every account of a phone, savings and debts too, from the bottom (DESIGN.md, Phones): Home has only the daily ones. */
export function AccountsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { ledger } = useLedger();
  // The sheet takes focus itself, so no row or figure inside it lights up as focused on open.
  const sheet = useRef<HTMLDivElement>(null);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent ref={sheet} initialFocus={sheet} side="bottom">
        {ledger && <Accounts ledger={ledger} />}
      </SheetContent>
    </Sheet>
  );
}

function Accounts({ ledger }: { ledger: Ledger }) {
  const panel = useAccountsPanel(ledger);
  const [reporting, setReporting] = useState(false);
  const newAccount = useNewAccount();
  return (
    <>
      <SheetHeader className="shrink-0">
        <div className="absolute top-4 left-4 flex gap-2">
          <Button
            variant="close"
            size="icon-sm"
            aria-label={m.account_new()}
            onClick={() => newAccount()}
          >
            <IoAdd />
          </Button>
          <Button
            variant="close"
            size="icon-sm"
            aria-label={m.accounts_report_title()}
            onClick={() => setReporting(true)}
          >
            <IoPieChart />
          </Button>
        </div>
        <SheetTitle>{m.accounts_title()}</SheetTitle>
      </SheetHeader>
      <div className="flex min-h-0 flex-col overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <AccountsList ledger={ledger} panel={panel} />
      </div>
      <AccountsReportDialog
        ledger={ledger}
        debts={panel.debts}
        open={reporting}
        onOpenChange={setReporting}
      />
    </>
  );
}
